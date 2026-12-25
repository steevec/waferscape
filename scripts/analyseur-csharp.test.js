// Contrôles des langages lus par un module à part (analyzer/langages/) : le contrat commun, puis C#.
// Chaque projet est écrit pour l'occasion dans un dossier temporaire.

import './francais.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { analyser } from '../analyzer/analyze.js';
import { analysePour } from '../analyzer/model.js';
import { classer, moduleDe } from '../analyzer/classer.js';
import { LANGAGES } from '../analyzer/langages/index.js';
import { EXTENSIONS, extraire } from '../analyzer/scan.js';
import { boucles } from '../viewer/boucles.js';

function modele(t, arbre) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-langages-'));
  t.after(() => fs.rmSync(racine, { recursive: true, force: true }));
  for (const [rel, contenu] of Object.entries(arbre)) {
    const cible = path.join(racine, rel);
    fs.mkdirSync(path.dirname(cible), { recursive: true });
    fs.writeFileSync(cible, contenu);
  }
  return analyser(racine, { cache: false });
}
// Liens du modèle : « de > vers », par nom de fichier sans extension, triés.
const liens = (m) => {
  const nom = new Map(m.elements.map((e) => [e.id, e.name.replace(/\.cs$/, '')]));
  return m.links.map((l) => `${nom.get(l.from)} > ${nom.get(l.to)}`).sort();
};
const cs = (texte) => extraire('cs', texte);
const genre = (chemin, texte = 'class X { }') => { const { layer, kind } = classer(chemin, 'cs', cs(texte)); return `${layer}/${kind}`; };

test('Langages : chaque module tient le contrat commun', () => {
  const vues = new Set();
  for (const [code, l] of LANGAGES) {
    assert.equal(l.langue, code);
    for (const f of ['extraire', 'classer', 'relier']) assert.equal(typeof l[f], 'function', `${code}.${f}`);
    for (const x of l.extensions) {
      assert.match(x, /^[a-z\d]+$/);
      assert.equal(EXTENSIONS[x], code, `.${x} est lue`);
      assert.ok(!vues.has(x), `.${x} n'appartient qu'à un langage`);
      vues.add(x);
    }
    const e = l.extraire('', `vide.${l.extensions[0]}`);
    assert.deepEqual(JSON.parse(JSON.stringify(e)), e, `${code} : le relevé va dans le cache, en JSON`);
    assert.match(Object.values(l.classer({ nom: 'a', base: 'a', dossiers: [] }, e)).join('/'), /^(interface|front|server|data|database)\/\w+$/);
  }
});

test('C# : chaînes, commentaires et directives sont masqués, le code d’une interpolation reste lu', () => {
  const e = cs(`#region class Region { }
// class Ligne { }
/* class Bloc { } */
class Vraie {
  string a = "class Simple { } \\" class Echappee { }";
  string b = @"class Verbatim { } "" class Doublee { } \\";
  string c = """
    class Brute { " }
    """;
  char d = '"', f = '\\'', g = '{';
  string h = $"{{class Accolade}} {Outil.Lire($"{Autre.Nom}")} class Fin";
  string i = $$"""{class Litteral} {{Troisieme.Nom}}""";
  string j = $@"C:\\{Chemin.Racine}\\";
}
class Derniere { }
`);
  assert.equal(e.classes, 2);
  assert.deepEqual(e.declare.map((d) => d[1]), ['Vraie', 'Derniere']);
  const noms = e.emploie.join(' ');
  for (const n of ['Outil', 'Autre', 'Troisieme', 'Chemin']) assert.match(noms, new RegExp(`\\b${n}\\b`));
  assert.doesNotMatch(noms, /Litteral|Accolade|Fin/);
});

test('C# : déclarations et espaces de noms, en bloc, imbriqués ou pour tout le fichier', () => {
  assert.deepEqual(cs('namespace Jeu.Monde;\npublic partial class Carte<T> { enum Interne { A } }\nrecord struct Point(int X);\ndelegate void Appel(int x);').declare,
    [['Jeu.Monde', 'Carte', 1], ['Jeu.Monde', 'Point', 0], ['Jeu.Monde', 'Appel', 0]], 'un type imbriqué n’est pas déclaré');
  assert.deepEqual(cs('namespace A { namespace B { class C { } } interface D { } }\nclass E { }').declare,
    [['A.B', 'C', 0], ['A', 'D', 0], ['', 'E', 0]]);
});

test('C# : un type employé relie les deux fichiers, sous toutes ses formes', (t) => {
  const emplois = {
    Mere: 'class X : Cible { }', Generique: 'class X { List<Cible> a; }', Cree: 'class X { object a = new Cible(); }',
    Champ: 'class X { Cible a; }', Tableau: 'class X { Cible[] a; }', Nullable: 'class X { Cible? a; }',
    Parametre: 'class X { void F(int a, Cible b) { } }', Statique: 'class X { int a = Cible.Total; }',
    Type: 'class X { object a = typeof(Cible); }', Conversion: 'class X { object F(object o) { return (Cible)o; } }',
    Test: 'class X { bool F(object o) => o is Cible; }', Contrainte: 'class X<T> where T : Cible { }',
    Entier: 'class X { Jeu.Cible a; }',
  };
  const arbre = { 'Cible.cs': 'namespace Jeu; public class Cible { public static int Total; }' };
  for (const [nom, code] of Object.entries(emplois)) arbre[`${nom}.cs`] = (nom === 'Entier' ? '' : 'using Jeu;\n') + `namespace Essai.${nom} { ${code} }`;
  assert.deepEqual(liens(modele(t, arbre)), Object.keys(emplois).map((n) => `${n} > Cible`).sort());
});

test('C# : seul un type visible relie, et l’espace du fichier l’emporte', (t) => {
  assert.deepEqual(liens(modele(t, {
    'a/Outil.cs': 'namespace A; class Outil { }',
    'b/Outil2.cs': 'namespace B; class Outil { }',
    'Aveugle.cs': 'namespace C; class Aveugle { Outil o; }',
    'Voisin.cs': 'namespace B; class Voisin { Outil o; }',
    'Enfant.cs': 'namespace A.Fond; class Enfant { Outil o; }',
    'Ambigu.cs': 'using A; using B; namespace C; class Ambigu { Outil o; }',
    'Precis.cs': 'using A; using B; namespace C; class Precis { A.Outil o; }',
  })), ['Enfant > Outil', 'Precis > Outil', 'Voisin > Outil2']);
});

test('C# : deux fichiers pour un type, pas de lien ; une classe partielle mène au fichier de son nom', (t) => {
  assert.deepEqual(liens(modele(t, {
    'x/Double.cs': 'class Double1 { }', 'y/Double.cs': 'class Double1 { }',
    'Carte.cs': 'partial class Carte { }', 'Carte.Rendu.cs': 'partial class Carte { }',
    'Un.cs': 'partial class Morceaux { }', 'Deux.cs': 'partial class Morceaux { }',
    'Emploi.cs': 'class Emploi { Double1 a; Carte b; Morceaux c; }',
  })), ['Carte.Rendu > Carte', 'Emploi > Carte']);
});

test('C# : un morceau de classe partielle mène au fichier de son nom, sans lien en retour ni boucle', (t) => {
  const m = modele(t, {
    'Carte.cs': 'namespace Jeu { public partial class Carte { int largeur; public void Ouvrir() { Dessiner(); } } }',
    'Carte.Rendu.cs': 'namespace Jeu { public partial class Carte { void Dessiner() { largeur = 3; } } }',
    'Jeu1.cs': 'namespace Jeu { public class Jeu1 { Carte c = new Carte(); } }',
  });
  assert.deepEqual(liens(m), ['Carte.Rendu > Carte', 'Jeu1 > Carte']);
  assert.ok(m.links.every((l) => l.kind === 'import' && !l.back));
  assert.equal(boucles(m).size, 0);
});

test('C# : employer un type est un lien différé ; en hériter, même par son nom entier, un lien fort', (t) => {
  const natures = (arbre) => { const m = modele(t, arbre), nom = new Map(m.elements.map((e) => [e.id, e.name.replace(/\.cs$/, '')])); return m.links.map((l) => [nom.get(l.from) + ' > ' + nom.get(l.to), l.deferred ?? '-', l.back ?? '-'].join(' ')).sort(); };
  assert.deepEqual(natures({ 'A.cs': 'class A { B b; }', 'B.cs': 'class B { void F(A a) { } }' }), ['A > B true deferred']);
  assert.deepEqual(natures({ 'A.cs': 'class A { B b = new B(); }', 'B.cs': 'class B : A { }' }), ['A > B true load']);
  assert.deepEqual(natures({
    'Mere.cs': 'namespace Base; public class Mere<T> { }', 'IPose.cs': 'namespace Base; public interface IPose { }',
    'Forme.cs': 'namespace Base; public class Forme { }', 'Autre.cs': 'namespace Base; public class Autre { }',
    'Fille.cs': 'namespace Jeu; class Fille<T> : Base.Mere<Base.Forme>, Base.IPose where T : Base.Autre { Base.IPose p; }',
    'Seule.cs': 'using Base; namespace Jeu; class Seule<T> where T : Forme, IPose { }',
  }), ['Fille > Autre true -', 'Fille > Forme true -', 'Fille > IPose - -', 'Fille > Mere - -', 'Seule > Forme true -', 'Seule > IPose true -']);
  const m = modele(t, { 'A.cs': 'class A { B b; }', 'B.cs': 'class B { C c; }', 'C.cs': 'class C : A { }' });
  assert.deepEqual([boucles(m).size, boucles(m, true).size], [3, 0], 'la boucle reste visible, mais ne tient qu’à des types');
});

test('C# : une classe mère écrite avec son espace de noms classe toujours le fichier', () => {
  assert.equal(genre('Accueil.cs', 'class Accueil : Microsoft.AspNetCore.Mvc.Controller { }'), 'server/routes');
});

test('C# : le morceau d’une classe partielle ne rejoint pas son homonyme d’un autre espace de noms', (t) => {
  assert.deepEqual(liens(modele(t, {
    'a/Carte.cs': 'namespace A; partial class Carte { }', 'a/Carte.Rendu.cs': 'namespace A; partial class Carte { }',
    'b/Carte.Un.cs': 'namespace B; partial class Carte { }', 'b/Carte.Deux.cs': 'namespace B; partial class Carte { }',
  })), ['Carte.Rendu > Carte']);
});

test('Razor : le code associé garde son seul lien, un autre morceau mène à l’écran', (t) => {
  const m = modele(t, {
    'App.csproj': '<Project><PropertyGroup><RootNamespace>App</RootNamespace></PropertyGroup></Project>',
    'Bouton.razor': '<button>@Texte</button>\n@code { string Texte = "x"; }',
    'Bouton.razor.cs': 'namespace App;\npublic partial class Bouton { }',
    'Bouton.Style.cs': 'namespace App;\npublic partial class Bouton { }',
  });
  assert.deepEqual(liens(m), ['Bouton.Style > Bouton.razor', 'Bouton.razor > Bouton.razor']);
  assert.ok(m.links.every((l) => !l.back));
  assert.equal(boucles(m).size, 0);
});

test('C# : using globaux, statiques et alias', (t) => {
  assert.deepEqual(liens(modele(t, {
    'src/App/Globaux.cs': 'global using Commun;',
    'src/Commun/Outil.cs': 'namespace Commun; class Outil { }',
    'src/App/Dedans.cs': 'namespace App; class Dedans { Outil o; }',
    'src/Autre/Dehors.cs': 'namespace Autre; class Dehors { Outil o; }',
    'src/Autre/Statique.cs': 'using static Commun.Outil; namespace Autre; class Statique { }',
    'src/Autre/Alias.cs': 'using O = Commun.Outil; namespace Autre; class Alias { O o; }',
  })), ['Alias > Outil', 'Dedans > Outil', 'Statique > Outil'], 'un using global ne vaut que pour son projet');
});

test('C# : un attribut désigne sa classe, un membre du même nom qu’un type ne relie pas', (t) => {
  assert.deepEqual(liens(modele(t, {
    'MarqueAttribute.cs': 'class MarqueAttribute { }',
    'Etat.cs': 'class Etat { }',
    'Porteur.cs': '[Marque] class Porteur { }',
    'Membre.cs': 'class Membre { int Etat; int F() { return Etat.CompareTo(1); } void Etats() { Lancer(Etat); } }',
  })), ['Porteur > MarqueAttribute']);
});

test('C# : couche et genre', () => {
  assert.equal(genre('Coeur/Moteur.cs'), 'server/class');
  assert.equal(genre('Program.cs', 'Console.WriteLine(1);'), 'server/functions');
  assert.equal(genre('Tests/Moteur.cs'), 'server/test');
  assert.equal(genre('Jeu/MoteurTests.cs'), 'server/test');
  assert.equal(genre('Jeu/Verif.cs', 'class V { [Test] public void A() { } }'), 'server/test');
  assert.equal(genre('Jeu/Contest.cs'), 'server/class');
  assert.equal(genre('Models/Client.cs'), 'data/model');
  assert.equal(genre('Jeu/Reglages.cs', 'class R : ScriptableObject { }'), 'data/model');
  assert.equal(genre('Base.cs', 'class B : DbContext { }'), 'data/model');
  assert.equal(genre('UI/Barre.cs', 'class B : MonoBehaviour { }'), 'front/component');
  assert.equal(genre('MainWindow.xaml.cs', 'partial class MainWindow : Window { }'), 'front/component');
  assert.equal(genre('Web/ClientsController.cs', 'class C : ControllerBase { }'), 'server/routes');
});

test('C# : tests, routes et SQL relevés', () => {
  assert.equal(cs('class T { [TestCase(1)]\n[TestCase(2)] public void A(int x) { }\n[Fact] public void B() { } }').tests, 2);
  const api = cs('app.MapGet("/clients/{id}", () => 1);\ngroupe.MapPost("/", () => 2);');
  assert.equal(api.routes, 2);
  assert.deepEqual(api.chemins, ['/clients/{id}'], 'l’adresse sous un préfixe inconnu n’est pas retenue');
  assert.equal(cs('class C { [HttpGet("{id}")] public int A() => 1; [HttpPost] public int B() => 1; }').routes, 2);
  assert.ok(cs('class S { string q = @"SELECT id FROM clients WHERE id = 1"; }').citations.some((c) => c[0] === 'clients'));
});

test('C# : modules, entrée et fichiers générés', (t) => {
  assert.equal(moduleDe('Assets/_Project/Scripts/Combat/Tir.cs', 'cs'), 'Combat');
  assert.equal(moduleDe('_project/combat/tir.js', 'js'), '_project', 'les conteneurs d’Unity ne valent que pour C#');
  const m = modele(t, {
    'Program.cs': 'var a = new Moteur();', 'Moteur.cs': 'class Moteur { }',
    'obj/Debug/Cache.cs': 'class Cache { }', 'Ecran.Designer.cs': 'partial class Ecran { }', 'Vue.g.cs': 'class Vue { }',
  });
  assert.deepEqual(m.elements.map((e) => e.path), ['Program.cs', 'Moteur.cs'], 'l’entrée en tête');
  assert.equal(m.elements[0].kind, 'entry');
  assert.deepEqual(liens(m), ['Program > Moteur']);
  assert.deepEqual(m.analysis.limits, ['3 fichiers générés par un outil ignorés.']);
  assert.deepEqual(analysePour(m.analysis, 'en').limits, ['3 tool-generated files skipped.']);
});

// Même exigence que pour les autres langues (analyseur.test.js) : le temps reste proportionnel à la taille.
test('C# : linéaire sur les fichiers mal formés ou très chargés', () => {
  const unites = ['class A { ', 'class A ', 'class A : ', 'class A where ', 'class A(', 'class A : B(', 'class A<', 'namespace A { ', 'namespace A.', 'using ', 'using A.', 'delegate ', 'delegate A ', 'A<', 'A<B,', 'A.', 'A ', '(A)', '(', '[', '[Test]', '[Test',
    'where T : ', 'app.MapGet( ', '$"{', '$"', '@"', '"""', '$$"""{{', "'", '{', '}', '#', '/*', '/', '? ', 'partial ', 'global using '];
  for (const u of [...unites, ' ', '\n']) {
    const texte = 'class Z : A\n' + u.repeat(Math.ceil(400000 / u.length)), debut = performance.now();
    cs(texte);
    const ms = performance.now() - debut;
    assert.ok(ms < 5000, `« ${u} » : ${Math.round(ms)} ms`);
  }
});
