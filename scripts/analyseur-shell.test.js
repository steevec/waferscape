// Contrôles de la lecture des scripts Shell (analyzer/langages/shell.js). Le contrat commun à tous les
// langages est vérifié dans analyseur-csharp.test.js. Chaque projet est écrit pour l'occasion.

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
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-shell-'));
  t.after(() => fs.rmSync(racine, { recursive: true, force: true }));
  for (const [rel, contenu] of Object.entries(arbre)) {
    const cible = path.join(racine, rel);
    fs.mkdirSync(path.dirname(cible), { recursive: true });
    fs.writeFileSync(cible, contenu);
  }
  return analyser(racine, { cache: false });
}
// Liens du modèle : « de > vers nature », triés.
const liens = (m) => {
  const nom = new Map(m.elements.map((e) => [e.id, e.path]));
  return m.links.map((l) => `${nom.get(l.from)} > ${nom.get(l.to)} ${l.kind}`).sort();
};
const shell = (texte, chemin = 'a.sh') => extraire('shell', texte, chemin);
const genre = (chemin, texte = 'f() { :; }') => { const { layer, kind } = classer(chemin, 'shell', shell(texte, chemin)); return `${layer}/${kind}`; };
// Ce qu'un script placé dans tools/ cite, parmi ces fichiers.
const FICHIERS = { 'tools/b.sh': ':', 'tools/lib/c.sh': ':', 'tools/p.py': 'x = 1', 'tools/n.js': 'n()', 'racine.sh': ':', 'racine.php': '<?php f();' };
const cites = (t, script) => liens(modele(t, { ...FICHIERS, 'tools/a.sh': script })).filter((l) => l.startsWith('tools/a.sh')).map((l) => l.slice('tools/a.sh > '.length));

test('Shell : fonctions et décisions, hors chaînes, commentaires et heredocs', () => {
  const e = shell(String.raw`#!/usr/bin/env bash
# faux() { if x; then y; fi }
un() { echo "deux() { if a && b"; }
function trois { :; }
function quatre() { echo 'cinq() { '; }
six ()
{
  cat <<'FIN'
sept() { if a; then b; fi }
FIN
  cat <<-EOF
	huit() { if
	EOF
}
if [ "$a" = 1 ] && [ -f x ]; then :; elif b || c; then :; fi
for f in *.txt; do while read -r l; do :; done; done
case "$1" in
  a|b) echo if ;;
  (c) : ;;
  *) : ;;
esac
echo if for while
n=$(( (1 + 2) * 3 )); tab=(if for while)
`);
  assert.equal(e.fonctions, 4);
  assert.equal(e.branchements, 9, 'if, &&, elif, ||, for, while et trois cas');
});

test('Shell : inclusions, depuis le dossier du script', (t) => {
  for (const s of [
    '. "$(dirname "$0")/b.sh"', 'source "$(dirname "${BASH_SOURCE[0]}")/b.sh" arg  # note', '. "${BASH_SOURCE%/*}/b.sh"', '. `dirname $0`/b.sh',
    'ICI="$(cd "$(dirname "$0")" && pwd)"\n. "$ICI/b.sh"', 'ICI=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" &> /dev/null && pwd -P) || exit 1\n. "${ICI}/b.sh"',
    'R="$(cd "$(dirname "$0")/.." && { pwd -W 2>/dev/null || pwd -P; })"\n. "$R/tools/b.sh"', 'd=$( dirname $( readlink -f ${BASH_SOURCE[0]} ) )\nsource $d/b.sh',
    'cd "$(dirname "$0")/.." || exit 1\n. tools/b.sh', 'readonly D="$(dirname "$0")"\nif [ -f "$D/b.sh" ]; then . "$D/b.sh"; fi', '. ./b.sh', '. tools/b.sh',
    'P="$(pwd -W 2>/dev/null || pwd)"\n. "$P/tools/b.sh"', '. "$PWD/tools/b.sh"', 'R=$(git rev-parse --show-toplevel)\ncd "$R" && . tools/b.sh',
    'f() { cd /tmp; }\nf\n. ./b.sh', '(cd /tmp; ls)\n. ./b.sh',
  ]) assert.deepEqual(cites(t, s), ['tools/b.sh include'], s);
});

test('Shell : un chemin incertain ne fait pas de lien', (t) => {
  for (const s of [
    '. "$fichier"', 'source "$1"', '. "$INCONNU/b.sh"', '. "${V:?}/b.sh"', '. /etc/b.sh', '. ~/b.sh', 'cd /tmp\n. ./b.sh', 'cd "$X" && bash b.sh',
    'D="$(dirname "$0")"\nD=/opt\n. "$D/b.sh"', 'D="$(dirname "$0")"\nread -r D\n. "$D/b.sh"', 'echo "bash tools/b.sh"', "echo '. ./b.sh'", '# . ./b.sh',
    'cat <<EOF\n. ./b.sh\nEOF', "ssh h 'bash tools/b.sh'", 'cp tools/b.sh /tmp', 'bash -c "tools/b.sh"', 'python -m p', 'command -v ./b.sh', 'echo > ./b.sh', 'cat < ./b.sh', '. ./absent.sh',
  ]) assert.deepEqual(cites(t, s), [], s);
  // Lancé de la racine ou de son dossier : deux fichiers possibles.
  assert.deepEqual(liens(modele(t, { 'x.sh': ':', 'd/x.sh': ':', 'd/a.sh': 'bash x.sh' })), []);
});

test('Shell : appels, y compris vers une autre langue', (t) => {
  const cas = {
    './b.sh': 'tools/b.sh', 'bash tools/b.sh 6': 'tools/b.sh', 'sh -eu tools/b.sh': 'tools/b.sh', 'bash -o pipefail tools/b.sh': 'tools/b.sh', 'exec bash "$(dirname "$0")/lib/c.sh" "$@"': 'tools/lib/c.sh',
    'if ! bash racine.sh; then :; fi': 'racine.sh', 'X=1 nohup tools/b.sh > log 2>&1 &': 'tools/b.sh', 'v=$(cd "$(dirname "$0")" && python p.py | tail -1)': 'tools/p.py',
    'sudo -u www timeout 30 python3 -u tools/p.py': 'tools/p.py', '"$PYTHON" tools/p.py': 'tools/p.py', 'node --import ./x.js tools/n.js': 'tools/n.js', '/usr/bin/php8.4 -d a=1 racine.php': 'racine.php',
    'blender -b --python tools/p.py -- x': 'tools/p.py', '"$B" -b --python "$PWD/tools/p.py"': 'tools/p.py', 'python -m pytest -q tools/p.py::test_a': 'tools/p.py', 'uv run --python 3.13 tools/p.py': 'tools/p.py',
    'env -u A B=1 node tools/n.js': 'tools/n.js', 'echo "$(tools/b.sh)"': 'tools/b.sh', 'bash \\\n  tools/b.sh': 'tools/b.sh', 'case x in\n a) tools/b.sh ;;\nesac': 'tools/b.sh',
  };
  for (const [s, vers] of Object.entries(cas)) assert.deepEqual(cites(t, s), [`${vers} call`], s);
});

test('Shell : fins de ligne Windows', (t) => {
  assert.deepEqual(cites(t, 'cat <<FIN\r\nbash racine.sh\r\nFIN\r\nbash \\\r\n  tools/b.sh\r\n. ./lib/c.sh\r\n'), ['tools/b.sh call', 'tools/lib/c.sh include']);
});

test('Shell : classement, tests et Bats', (t) => {
  assert.equal(genre('bin/deploie.sh'), 'server/functions');
  assert.equal(genre('tests/lance.sh'), 'server/test');
  assert.equal(genre('tools/test-envoi.sh'), 'server/test');
  assert.equal(genre('tools/latest.sh'), 'server/functions');
  assert.equal(shell('test_un() { :; }\ntest_deux() { :; }\naide() { :; }', 'tests/a.sh').tests, 0, 'le nom du fichier décide');
  assert.equal(shell('test_un() { :; }\ntest_deux() { :; }\naide() { :; }', 'a_test.sh').tests, 2);
  const bats = '@test "un" {\n  run ./b.sh\n}\n@test "deux" {\n  [ 1 ]\n}\n';
  assert.equal(shell(bats, 'x/a.bats').tests, 2);
  assert.equal(genre('x/a.bats', bats), 'server/test');
  const m = modele(t, { 'test/a.bats': 'load aide\nload ../commun.bash\n@test "x" { run "$BATS_TEST_DIRNAME/../b.sh"; bash "$BATS_TEST_DIRNAME/../b.sh"; }', 'test/aide.bash': ':', 'commun.bash': ':', 'b.sh': ':' });
  assert.deepEqual(liens(m), ['test/a.bats > b.sh call', 'test/a.bats > commun.bash include', 'test/a.bats > test/aide.bash include']);
});

test('Shell : appels réseau et SQL', () => {
  assert.equal(shell('curl -s u | jq .\nif wget u; then :; fi\necho curl').externes, 2);
  const tables = (s) => (shell(s).citations || []).map((c) => c[0]);
  assert.ok(tables('mysql -e "SELECT id FROM clients WHERE id = 1"').includes('clients'));
  assert.ok(tables('psql base <<SQL\nSELECT id FROM commandes WHERE id = 1;\nSQL').includes('commandes'));
  assert.deepEqual(tables('echo "SELECT id FROM clients WHERE id = 1"'), [], 'un message n’est pas une requête');
});

test('Shell : un script ne décide pas du côté du JavaScript voisin', (t) => {
  const m = modele(t, { 'outil/a.js': 'a()', 'outil/b.sh': ':', 'outil/c.sh': ':' }), seul = modele(t, { 'outil/a.js': 'a()' });
  const couche = (x) => x.elements.find((e) => e.path === 'outil/a.js').layer;
  assert.equal(couche(m), couche(seul));
});

// Même exigence que pour les autres langues (analyseur.test.js) : le temps reste proportionnel à la taille.
// Textes deux fois plus courts : les formes sont plus nombreuses, et une lecture quadratique y dépasse encore la limite.
test('Shell : linéaire sur les fichiers mal formés ou très chargés', () => {
  const unites = ['"', "'", '`', '$(', '$((', '${', '${a', '${a:-', '"$(', '"${a:-', '"`', '(', ')', '((', '{ ', '} ', '}', 'f() { ', 'f()', 'f( ', 'function f ', 'function ', 'a=', 'a=(', 'a+=', 'a="$a/b"\n', 'a=$0/b\n', 'a[', 'a[ ',
    'case x in ', 'case x in a) ', 'esac ', ';;', 'if ', 'fi ', '<<A\n', '<<A ', '<<A', "<<'A", '<<-', '<<<', '<(', '<', '>', '2>', '&>', '&', '&&', '|', '||', '#', ' #', '`#', '`# `', 'a=()', '=()', '\\', '\\\n', '\\\r\n', '$', "$'", "$'\\", '$"', '$0', '$a', '${0%/*}', '${BASH_SOURCE[0]',
    'cd a\n', 'cd ..\n', 'cd "$(dirname "$0")"\n', '$(dirname ', '`dirname ', 'dirname $0 ', '. a\n', '. ./a.sh\n', '. ', 'bash ', 'bash a/b.sh;', 'sudo ', 'env A=1 ', 'python -W ', 'python -m pytest a.py ', 'pytest a.py ', 'x --python ', '$PWD/', 'a=$PWD/a\n', 'mysql ', 'mysql <<A\n', "mysql -e 'SELECT a FROM b' | ", 'SELECT * FROM a ', 'export a=b ', 'for a in ', 'read a ', '@test "a" {\n', 'a', '/', '../', ' ', '\t', '\n', '\r\n'];
  for (const [tete, chemin] of [['', 'a.sh'], ['cd "$(dirname "$0")"\nX="$(', 'a.sh'], ['mysql <<Z\n', 'd/a.bats'], [`a="$0/${'b/'.repeat(120)}"\nmysql a=`, 'a.sh']]) for (const u of unites) {
    const texte = tete + u.repeat(Math.ceil(100000 / u.length)), debut = performance.now();
    shell(texte, chemin);
    const ms = performance.now() - debut;
    assert.ok(ms < 2500, `« ${u} » : ${Math.round(ms)} ms`);
  }
});
