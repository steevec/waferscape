// Contrôles de la lecture des scripts PowerShell (analyzer/langages/powershell.js). Le contrat commun à tous les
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

// `arbre` : un objet, ou une fonction de la racine quand un script porte un chemin absolu.
function modele(t, arbre) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-ps-'));
  t.after(() => fs.rmSync(racine, { recursive: true, force: true }));
  for (const [rel, contenu] of Object.entries(typeof arbre === 'function' ? arbre(racine) : arbre)) {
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
const ps = (texte, chemin = 'a.ps1') => extraire('ps', texte, chemin);
const genre = (chemin, texte = 'function F { }') => { const { layer, kind } = classer(chemin, 'ps', ps(texte, chemin)); return `${layer}/${kind}`; };
// Ce qu'un script placé dans tools/ cite, parmi ces fichiers.
const FICHIERS = { 'tools/b.ps1': '1', 'tools/lib/c.ps1': '1', 'tools/M.psm1': '1', 'tools/Mod/Mod.psm1': '1', 'tools/p.py': 'x = 1', 'tools/n.js': 'n()', 'tools/s.sh': ':', 'racine.ps1': '1' };
const cites = (t, script, nom = 'tools/a.ps1') => liens(modele(t, { ...FICHIERS, [nom]: script })).filter((l) => l.startsWith(`${nom} >`)).map((l) => l.slice(nom.length + 3));

test('PowerShell : fonctions et décisions, hors chaînes, commentaires et textes libres', () => {
  const e = ps(String.raw`#Requires -Version 5
<# function Faux { if (1) {} }
#>
# function Faux2 { }
function Un { param([string]$A = "x", [switch]$B) Write-Host "function Deux { if ($A) { } }" }
Function Get-Trois($x) { 'function Quatre { }' }
filter Cinq { $_ }
function script:Six
{
  $t = @'
function Sept { if (1) { } }
'@
  $u = @"
function Huit { if (1) { } "x" }
"@
}
if ($a -eq 1 -and ($b -or $c)) { } elseif ($d) { } else { }
foreach ($f in Get-ChildItem) { while ($true) { break } }
for ($i = 0; $i -lt 3; $i++) { }
do { } until ($x)
switch ($y) { 'a' { 1 } 'b' { if ($z) { } } default { } }
try { } catch [System.IO.IOException] { } finally { }
Get-Item x | ForEach-Object { $_ } | foreach { $_ }
Write-Host if for while
$h = @{ if = 1; function = 'x' }
`);
  assert.equal(e.fonctions, 4);
  assert.equal(e.branchements, 12, 'if, -and, -or, elseif, foreach, while, for, until, deux cas, un if, catch');
});

test('PowerShell : décisions, formes rares', () => {
  for (const [s, n] of [
    ['$h = @{ A = if ($x) { 1 } else { 2 }; if = 3 }', 1], ['switch ($x) { { $_ -gt 3 } { 1 } { $_ -lt 1 } { 2 } }', 2], ["switch ($x)\n{\n  'a'\n  { 1 }\n  default\n  { 2 }\n}", 1],
    ['if ($a-and !($b)-or $c) { }', 3], ['$t = @"\n$(if ($x) { @\'\nif (1)\n\'@ })\n"@\nif ($y) { }', 2], ['$t = @"\n"@\nif ($y) { }', 1],
  ]) assert.equal(ps(s).branchements, n, s);
});

test('PowerShell : classes et méthodes', () => {
  const e = ps(`class Outil : Base {
  [string]$Nom = 'x'
  Outil([string]$n) { $this.Nom = $n }
  [void] Lancer([int]$a, [int]$b) { if ($a) { Write-Host $a } }
}
enum Etat { Un; Deux }
function F { }`);
  assert.deepEqual([e.classes, e.methodes, e.fonctions, e.branchements], [2, 2, 1, 1]);
});

test('PowerShell : inclusions, depuis le dossier du script', (t) => {
  for (const s of [
    '. "$PSScriptRoot\\b.ps1"', '. $PSScriptRoot\\b.ps1', '. "${PSScriptRoot}/b.ps1" -X 1 # note', '. (Join-Path $PSScriptRoot \'b.ps1\')', '. (Join-Path -Path $PSScriptRoot -ChildPath b.ps1)',
    '$ici = Split-Path -Parent $MyInvocation.MyCommand.Path\n. "$ici\\b.ps1"', '$ici = Split-Path $MyInvocation.MyCommand.Definition -Parent\r\n. "$ici/b.ps1"\r\n', '. "$(Split-Path -Parent $PSCommandPath)\\b.ps1"',
    '$r = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path\n. "$r\\tools\\b.ps1"', '[string]$r = Split-Path $PSScriptRoot\n. ($r + "\\tools\\b.ps1")', '$r = (Get-Item $PSScriptRoot).Parent.FullName\n. "$r\\tools\\b.ps1"',
    '. ([IO.Path]::Combine($PSScriptRoot, "..", "tools", "b.ps1"))', '$f = [System.IO.Path]::GetFullPath("$PSScriptRoot\\b.ps1")\n. $f', '. .\\b.ps1', '. tools\\b.ps1', '. .\\B.PS1',
    'Set-Location $PSScriptRoot\n. .\\b.ps1', 'Push-Location ..\nPop-Location\n. .\\b.ps1', 'function F { Set-Location C:\\ }\n. .\\b.ps1', 'if (-not $PSScriptRoot) { $PSScriptRoot = Split-Path $MyInvocation.MyCommand.Path }\n. "$PSScriptRoot\\b.ps1"',
    '$s = \'b.ps1\'\n. "$PSScriptRoot\\$s"', 'if (Test-Path "$PSScriptRoot\\b.ps1") { . "$PSScriptRoot\\b.ps1" }',
  ]) assert.deepEqual(cites(t, s), ['tools/b.ps1 include'], s);
});

test('PowerShell : modules', (t) => {
  for (const s of ['Import-Module "$PSScriptRoot\\M.psm1" -Force', 'Import-Module -Name .\\M.psm1', 'ipmo $PSScriptRoot\\M', 'using module .\\M.psm1', 'Import-Module (Join-Path $PSScriptRoot "M.psd1")']) assert.deepEqual(cites(t, s), ['tools/M.psm1 import'], s);
  assert.deepEqual(cites(t, 'Import-Module "$PSScriptRoot\\Mod"'), ['tools/Mod/Mod.psm1 import']);
  assert.deepEqual(cites(t, 'Import-Module M\nImport-Module ActiveDirectory'), [], 'un module installé, cité par son nom');
});

test('PowerShell : un chemin incertain ne fait pas de lien', (t) => {
  for (const s of [
    '. $fichier', '. "$inconnu\\b.ps1"', '. "$env:RACINE\\b.ps1"', '. C:\\b.ps1', '. ~\\b.ps1', 'Set-Location C:\\tmp\n. .\\b.ps1', 'cd $x; .\\b.ps1', 'param($R = $PSScriptRoot)\n. "$R\\b.ps1"',
    'function F($R) { . "$R\\b.ps1" }\n$R = $PSScriptRoot', '$d = $PSScriptRoot\n$d = "C:\\x"\n. "$d\\b.ps1"', '$d = $PSScriptRoot\n$d += "x"\n. "$d\\b.ps1"', 'foreach ($d in $PSScriptRoot, "x") { . "$d\\b.ps1" }',
    '$d = if ($x) { $PSScriptRoot } else { "C:" }\n. "$d\\b.ps1"', '$d = $PSScriptRoot | Split-Path\n. "$d\\tools\\b.ps1"', 'Write-Host ". .\\b.ps1"', "'.\\b.ps1'", '"$PSScriptRoot\\b.ps1"', '# . .\\b.ps1', '<#\n. .\\b.ps1\n#>',
    '$t = @"\n. .\\b.ps1\n"@', 'Copy-Item .\\b.ps1 C:\\tmp', 'Get-Content "$PSScriptRoot\\b.ps1"', 'powershell -Command ".\\b.ps1"', '"x" > .\\b.ps1', '. .\\absent.ps1', '$x.Path\\b.ps1', '. "$PSScriptRoot\\*.ps1"',
  ]) assert.deepEqual(cites(t, s), [], s);
  // Lancé de la racine ou de son dossier : deux fichiers possibles.
  assert.deepEqual(liens(modele(t, { 'x.ps1': '1', 'd/x.ps1': '1', 'd/a.ps1': '.\\x.ps1' })), []);
});

test('PowerShell : appels, y compris vers une autre langue', (t) => {
  const cas = {
    '.\\b.ps1': 'tools/b.ps1', '& "$PSScriptRoot\\lib\\c.ps1" -A 1 2>&1 | Out-Host': 'tools/lib/c.ps1', "& (Join-Path $PSScriptRoot '..\\racine.ps1') -Id ([int]$x)": 'racine.ps1', '$r = & .\\b.ps1 @options': 'tools/b.ps1',
    'if (!(.\\b.ps1)) { }': 'tools/b.ps1', 'python "$PSScriptRoot\\p.py" 6': 'tools/p.py', '& $pythonExe -u tools\\p.py': 'tools/p.py', "& 'C:\\Program Files\\nodejs\\node.exe' .\\n.js": 'tools/n.js', 'uv run tools/p.py': 'tools/p.py',
    '$v = Join-Path $PSScriptRoot "s.sh"\n& $GitBash $v lancer': 'tools/s.sh', '$b = "C:\\Program Files\\Git\\bin\\bash.exe"\n& $b tools/s.sh *> log.txt': 'tools/s.sh', 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$PSScriptRoot\\b.ps1"': 'tools/b.ps1',
    'pwsh -NoLogo `\n  -File .\\b.ps1': 'tools/b.ps1', 'Start-Process python -ArgumentList "$PSScriptRoot\\p.py" -Wait': 'tools/p.py', 'Start-Process -FilePath node -ArgumentList @("--trace-warnings", (Join-Path $PSScriptRoot "n.js")) -NoNewWindow': 'tools/n.js',
    'Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile -File `"$PSScriptRoot\\b.ps1`" -X"': 'tools/b.ps1', '$a = "-NoProfile", "-File", "$PSScriptRoot\\b.ps1"\nStart-Process powershell -ArgumentList $a': 'tools/b.ps1',
    '$a = @(\n  "--background"\n  "--python", "$PSScriptRoot\\p.py"\n)\n& $Blender @a': 'tools/p.py', 'Start-Process node n.js -WorkingDirectory $PSScriptRoot': 'tools/n.js', 'Start-Job -FilePath .\\b.ps1': 'tools/b.ps1',
    "$x = New-ScheduledTaskAction -Execute $pythonw -Argument '\"tools\\p.py\"'": 'tools/p.py',
    'New-ScheduledTaskAction -Execute conhost.exe -Argument "--headless powershell.exe -File $PSScriptRoot\\b.ps1"': 'tools/b.ps1', 'switch ($x) { "a" { .\\b.ps1 } }': 'tools/b.ps1', '$h = @{ A = & .\\b.ps1; B = 2 }': 'tools/b.ps1', 'try { .\\b.ps1 } catch { }': 'tools/b.ps1',
    'Get-Item x | ForEach-Object { .\\b.ps1 $_ }': 'tools/b.ps1', 'python -m pytest tools/p.py::test_a': 'tools/p.py', "[Parameter(Mandatory=$true)][ValidateSet('a','b')]$z = 1\n.\\b.ps1": 'tools/b.ps1', '$x[0] = "a[" ; .\\b.ps1': 'tools/b.ps1',
  };
  for (const [s, vers] of Object.entries(cas)) assert.deepEqual(cites(t, s), [`${vers} call`], s);
});

test('PowerShell : un chemin absolu ne mène qu’à un fichier du projet', (t) => {
  const m = modele(t, (racine) => ({ 'b.ps1': '1', 'a.ps1': `& "${path.join(racine, 'b.ps1').toUpperCase()}"\n& "${path.join(racine, '..', 'hors.ps1')}"\n` }));
  if (/^[a-z]:/i.test(process.cwd())) assert.deepEqual(liens(m), ['a.ps1 > b.ps1 call']);
});

test('PowerShell : désigné par un autre langage', (t) => {
  assert.deepEqual(liens(modele(t, {
    'x.ps1': '1', 'scripts/y.ps1': '1', 'a.js': "import path from 'node:path';\nspawn('powershell', ['-File', path.join(__dirname, 'x.ps1')]);\nconst S = path.join(RACINE, 'scripts', 'y.ps1');\n",
    'b.py': 'import os\nM = os.path.join(os.path.dirname(__file__), "x.ps1")\n', 'c.sh': 'powershell -NoProfile -File "$(cygpath -w "$(dirname "$0")/x.ps1")"\npwsh.exe scripts/y.ps1\n',
  })), ['a.js > scripts/y.ps1 path', 'a.js > x.ps1 path', 'b.py > x.ps1 path', 'c.sh > scripts/y.ps1 call', 'c.sh > x.ps1 call']);
});

test('PowerShell : classement et Pester', (t) => {
  assert.equal(genre('bin/deploie.ps1'), 'server/functions');
  assert.equal(genre('outils/Outil.psm1'), 'server/functions');
  assert.equal(genre('outils/Outil.Tests.ps1'), 'server/test');
  assert.equal(genre('tests/lance.ps1'), 'server/test');
  const pester = 'Describe "x" {\n  Context "y" {\n    It "un" { 1 | Should -Be 1 }\n    It \'deux\' -Skip { }\n  }\n}\n';
  assert.equal(ps(pester, 'x/verif.ps1').tests, 2);
  assert.equal(genre('x/verif.ps1', pester), 'server/test');
  assert.equal(ps('It "x" { }').tests, 0, 'une commande du même nom');
  for (const s of [
    '$here = Split-Path -Parent $MyInvocation.MyCommand.Path\n$sut = (Split-Path -Leaf $MyInvocation.MyCommand.Path) -replace \'\\.Tests\\.\', \'.\'\n. "$here\\$sut"',
    '$sut = (Split-Path -Leaf $MyInvocation.MyCommand.Path).Replace(".Tests.", ".")\n. "$PSScriptRoot\\$sut"', "BeforeAll {\n  . $PSCommandPath.Replace('.Tests.ps1', '.ps1')\n}",
  ]) assert.deepEqual(cites(t, s, 'tools/b.Tests.ps1'), ['tools/b.ps1 include'], s);
});

test('PowerShell : appels réseau et SQL', () => {
  assert.equal(ps('Invoke-RestMethod $u | Out-Null\n$r = Invoke-WebRequest -Uri u\nif (curl.exe -s u) { }\nWrite-Host iwr').externes, 3);
  const tables = (s) => (ps(s).citations || []).map((c) => c[0]);
  for (const s of ['$q = "SELECT id FROM clients WHERE id = $i"', '$q = @"\nSELECT id\nFROM clients WHERE id = 1\n"@', 'Invoke-Sqlcmd -Query "SELECT id FROM clients WHERE id = 1"', '$c.CommandText = "SELECT id FROM clients WHERE id = 1"', '"SELECT id FROM clients WHERE id = 1" | mysql base']) assert.ok(tables(s).includes('clients'), s);
  assert.deepEqual(tables('Write-Host "SELECT id FROM clients WHERE id = 1"'), [], 'un message n’est pas une requête');
});

test('PowerShell : un script ne décide pas du côté du JavaScript voisin', (t) => {
  const m = modele(t, { 'outil/a.js': 'a()', 'outil/b.ps1': '1', 'outil/c.ps1': '1' }), seul = modele(t, { 'outil/a.js': 'a()' });
  const couche = (x) => x.elements.find((e) => e.path === 'outil/a.js').layer;
  assert.equal(couche(m), couche(seul));
});

// Même exigence que pour les autres langues (analyseur.test.js) : le temps reste proportionnel à la taille.
test('PowerShell : linéaire sur les fichiers mal formés ou très chargés', () => {
  const unites = ['"', "'", "''", '""', '`', '$(', '"$(', '${', '${a', '$a', '$a:', '$a.b', '$a.b(', '$a[', '[', ']', '[a', '[a]', '[a]::b(', '[a[', '(', ')', '()', '{', '}', '@(', '@{', '@"\n', "@'\n", '@a ', '@', '<#', '#>', '#', ' #', 'function f ', 'function f { ',
    'class A { ', 'if ', 'if (', 'if ($a) { ', 'switch ($a) { ', "'a' { ", 'foreach ($a in ', 'param(', 'param($a = ', '$a = ', '$a=1;', '$a += ', '$a = $a + ', '$a = "$a/b"\n', '$a = $PSScriptRoot\n', '$a = Join-Path $a b\n', '$a = Split-Path $a\n', 'a, ', '$a = $a, $a\n', '$a = @($a)\n', '& ', '& $a ', '. ', '. .\\a.ps1\n', '.\\a\\b.ps1;',
    '| ', '|| ', '&& ', '> ', '2>&1 ', '--% ', '-and ', '-replace ', '+ ', '+', '- ', '=', '= ', ', ', ',', ';', '::', '.', '\\', '`\n', '`\r\n', 'cd a\n', 'pushd a\n', 'popd\n', 'Start-Process a -ArgumentList ', 'Start-Process a b\n', 'python -W ', 'python a/b.py\n', 'npx ', 'Import-Module .\\a\n', "$q = 'SELECT a FROM b'\n", "Invoke-Sqlcmd 'SELECT a FROM b' ", 'It "a" { ', 'é', ' ', '\n', '\r\n'];
  for (const tete of ['', '$a = ', `$a = "$PSScriptRoot/${'b/'.repeat(120)}"\n$l = $a, $a, $a\n& x `, 'Start-Process x -ArgumentList "']) for (const u of unites) {
    const texte = tete + u.repeat(Math.ceil(100000 / u.length)), debut = performance.now();
    ps(texte, 'd/a.ps1');
    const ms = performance.now() - debut;
    assert.ok(ms < 2500, `« ${u} » : ${Math.round(ms)} ms`);
  }
});
