// Contrôles de la lecture de Dart et Flutter (analyzer/langages/dart.js). Le contrat commun à tous les
// langages est vérifié dans analyseur-csharp.test.js. Chaque projet est écrit pour l'occasion.

import './francais.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { analyser } from '../analyzer/analyze.js';
import { classer, moduleDe } from '../analyzer/classer.js';
import { extraire } from '../analyzer/scan.js';

function modele(t, arbre) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-dart-'));
  t.after(() => fs.rmSync(racine, { recursive: true, force: true }));
  for (const [rel, contenu] of Object.entries(arbre)) {
    const cible = path.join(racine, rel);
    fs.mkdirSync(path.dirname(cible), { recursive: true });
    fs.writeFileSync(cible, contenu);
  }
  return analyser(racine, { cache: false });
}
// Liens du modèle : « de > vers », par chemin sans extension, triés.
const liens = (m) => {
  const nom = new Map(m.elements.map((e) => [e.id, e.path.replace(/\.dart$/, '')]));
  return m.links.map((l) => `${nom.get(l.from)} > ${nom.get(l.to)}`).sort();
};
const dart = (texte, chemin = 'a.dart') => extraire('dart', texte, chemin);
const genre = (chemin, texte = 'class X { }') => { const { layer, kind } = classer(chemin, 'dart', dart(texte, chemin)); return `${layer}/${kind}`; };

test('Dart : chaînes et commentaires sont masqués, le code d’une interpolation reste lu', () => {
  const e = dart(String.raw`// class Ligne { }
/* class Bloc { } /* class Imbrique { } */ class Encore { } */
class Vraie {
  var a = 'class Simple { } \' class Echappee { }';
  var b = r'class Brute { } \';
  var c = """
    class Triple { " }
    """;
  var d = r'''class TripleBrute { ' ${"$"}{ }''';
  var e = 'x ${"$"}{ok && f({'k': 'class Dedans { }'}) ? 'a' : "b"} class Apres { }';
}
class Seconde { }
`);
  assert.equal(e.classes, 2);
  assert.deepEqual(e.types, ['Vraie', 'Seconde']);
  assert.equal(e.branchements, 2, '« && » et « ? » de l’interpolation');
  assert.equal(dart("var a = 'non fermée\nclass Suite { }").classes, 1, 'une chaîne simple s’arrête en fin de ligne');
});

test('Dart : types, méthodes et fonctions', () => {
  const e = dart(`abstract class A<T extends Object> extends B<T> with C implements D {
  A(this.x);
  int f() { if (x) { g(); } return 1; }
  int g() => 2;
  Future<void> h() async { }
}
mixin M on A { void m() { } }
enum E { un, deux }
extension Plus on String { String deux() => this; }
void main() { f(); }`);
  assert.deepEqual([e.classes, e.types, e.bases, e.methodes], [3, ['A', 'M', 'E'], ['B'], 5]);
  assert.equal(dart('extension on String { int a() => 1; }\nint b() => 2;\nvoid c() { d(); }').fonctions, 3);
});

test('Dart : import, export, part et part of', (t) => {
  const m = modele(t, {
    'pubspec.yaml': 'name: "boutique" # le nom\nversion: 1.0.0\n',
    'lib/main.dart': `#!/usr/bin/env dart
// import 'commente.dart';
@TestOn('vm')
library boutique;
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:boutique/src/panier.dart' show Panier, Ligne;
import 'src/lent.dart'
    deferred as lent;
import 'src/base.dart'
    if (dart.library.html) 'src/web.dart'
    if (dart.library.io == 'src/faux.dart') 'src/poste.dart';
import '../../dehors.dart';
void main() { const s = "import 'src/faux.dart';"; f(import: 'src/faux.dart'); }`,
    'lib/src/panier.dart': "export 'lent.dart';\npart 'ligne.dart';\npart 'absent.dart';\nclass Panier { }",
    'lib/src/ligne.dart': "part of 'panier.dart';\nclass Ligne { }",
    'lib/src/orpheline.dart': "part of 'panier.dart';\nclass O { }",
    'lib/src/lent.dart': 'class Lent { }', 'lib/src/base.dart': 'int a() => 1;', 'lib/src/web.dart': 'int a() => 2;',
    'lib/src/poste.dart': 'int a() => 3;', 'lib/src/faux.dart': 'int a() => 4;', 'commente.dart': 'int a() => 5;',
  });
  assert.deepEqual(liens(m), [
    'lib/main > lib/src/base', 'lib/main > lib/src/lent', 'lib/main > lib/src/panier', 'lib/main > lib/src/poste', 'lib/main > lib/src/web',
    'lib/src/panier > lib/src/lent', 'lib/src/panier > lib/src/ligne', 'lib/src/panier > lib/src/orpheline',
  ]);
  const id = (p) => m.elements.find((e) => e.path === p).id;
  const refs = (a, b) => m.links.find((l) => l.from === id(a) && l.to === id(b)).refs;
  assert.equal(refs('lib/main.dart', 'lib/src/panier.dart'), 2, 'un « show » compte ses noms');
  assert.equal(refs('lib/src/panier.dart', 'lib/src/ligne.dart'), 1, '« part » et « part of » ne comptent qu’une fois');
});

test('Dart : plusieurs paquets dans un dépôt ; un nom en double ne relie que chez lui', (t) => {
  assert.deepEqual(liens(modele(t, {
    'app/pubspec.yaml': 'name: app\n', 'coeur/pubspec.yaml': 'name: coeur\n',
    'app/lib/a.dart': "import 'package:coeur/c.dart';\nimport 'package:exemple/e.dart';\nclass A { }",
    'coeur/lib/c.dart': 'class C { }',
    'x/pubspec.yaml': 'name: exemple\n', 'x/lib/e.dart': 'class E { }', 'x/bin/x.dart': "import 'package:exemple/e.dart';\nvoid main() { }",
    'y/pubspec.yaml': 'name: exemple\n', 'y/lib/e.dart': 'class E { }',
  })), ['app/lib/a > coeur/lib/c', 'x/bin/x > x/lib/e']);
});

test('Dart : couche et genre', () => {
  const widget = 'class X extends StatelessWidget { }';
  assert.equal(genre('lib/coeur/moteur.dart'), 'server/class');
  assert.equal(genre('lib/outils.dart', 'int a() => 1;'), 'server/functions');
  assert.equal(genre('test/moteur.dart'), 'server/test');
  assert.equal(genre('lib/moteur_test.dart'), 'server/test');
  assert.equal(genre('lib/contest.dart'), 'server/class');
  assert.equal(genre('lib/models/client.dart'), 'data/model');
  assert.equal(genre('lib/base.dart', 'class Clients extends Table { }'), 'data/model');
  assert.equal(genre('lib/barre.dart', widget), 'front/component');
  assert.equal(genre('lib/jeu/tir.dart', 'class Tir extends PositionComponent { }'), 'front/component');
  assert.equal(genre('lib/screens/accueil.dart', widget), 'front/page');
  assert.equal(genre('lib/accueil_page.dart', 'class X extends StatefulWidget { }'), 'front/page');
  assert.equal(genre('lib/accueil.dart', 'class AccueilScreen extends StatelessWidget { }'), 'front/page');
  assert.equal(genre('bin/api.dart', "import 'package:shelf_router/shelf_router.dart';\nvoid main() { app.get('/a', f); }"), 'server/routes');
});

test('Dart : tests, appels externes, événements, routes et SQL relevés', () => {
  assert.equal(dart("import 'package:test/test.dart';\nvoid main() { group('g', () { test('a', () { }); testWidgets('b', (t) async { }); }); }").tests, 2);
  assert.equal(dart("void main() { test('a'); }").tests, 0, 'une fonction « test » hors des tests');
  const e = dart("import 'package:http/http.dart' as http;\nclass C { f() { http.get(u); cache.get(u); Dio(); } var b = B(onPressed: f, onTap: () { }); }");
  assert.deepEqual([e.externes, e.evenements], [2, 2]);
  const api = dart("import 'package:shelf_router/shelf_router.dart';\nvoid main() { app.get('/clients/<id>', f); groupe.post('/', g); carte.get('cle'); }");
  assert.equal(api.routes, 2);
  assert.deepEqual(api.chemins, ['/clients/<id>'], 'l’adresse sous un préfixe inconnu n’est pas retenue');
  assert.ok(dart("var q = 'SELECT id '\n  'FROM clients WHERE id = 1';").citations.some((c) => c[0] === 'clients'), 'chaînes qui se suivent');
});

test('Dart : modules, entrée et fichiers générés', (t) => {
  assert.equal(moduleDe('lib/features/panier/ecran.dart', 'dart'), 'panier');
  const m = modele(t, {
    'pubspec.yaml': 'name: app\n', 'lib/main.dart': "import 'app.dart';\nvoid main() { }", 'lib/app.dart': 'class App { }',
    'lib/app.g.dart': 'class G { }', 'lib/app.freezed.dart': 'class F { }', 'lib/generated/l10n.dart': 'class L { }',
    'test/generated/lu.dart': 'class Lu { }',
  });
  assert.deepEqual(m.elements.map((e) => e.path), ['lib/main.dart', 'lib/app.dart', 'test/generated/lu.dart'], 'l’entrée en tête');
  assert.equal(m.elements[0].kind, 'entry');
  assert.deepEqual(liens(m), ['lib/main > lib/app']);
  assert.deepEqual(m.analysis.limits, ['3 fichiers générés par un outil ignorés.']);
});

// Même exigence que pour les autres langues (analyseur.test.js) : le temps reste proportionnel à la taille.
test('Dart : linéaire sur les fichiers mal formés ou très chargés', () => {
  const unites = ['class A { ', 'class A ', 'class A extends ', 'class A<', 'class A extends B<', 'mixin ', 'mixin class ', 'enum A ', 'extension ', 'extension on ', 'extension type ',
    "import 'a.dart';", 'import ', "import 'a' show b, ", "import 'a' if (", "part 'a';", '@A ', '@A(', '@A.', 'f(', 'f<', 'f<A>', 'f()', 'f() {', 'f() async ', '(', ')', 'app.get( ', '@Route(', '@Route.get(', '..get(',
    "'", '"', "'''", '"""', "r'", "'a' ", "'${", "'$a", "'\\", '${', '{', '}', '/*', '*/', '/', '$', '? ', 'test(', 'onA ', 'r', 'A', '<', ',', ' ', '\n'];
  for (const tete of ['', "import 'package:shelf_router/a.dart' show ", "import 'package:test/a.dart';\nclass Z extends A\n"]) for (const u of unites) {
    const texte = tete + u.repeat(Math.ceil(200000 / u.length)), debut = performance.now();
    dart(texte);
    const ms = performance.now() - debut;
    assert.ok(ms < 2500, `« ${u} » : ${Math.round(ms)} ms`);
  }
});
