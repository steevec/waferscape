// Contrôles de la lecture des scripts Batch (analyzer/langages/batch.js). Le contrat commun à tous les langages est
// vérifié dans analyseur-csharp.test.js. Chaque projet est écrit pour l'occasion.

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
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'waferscape-bat-'));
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
const bat = (texte, chemin = 'a.bat') => extraire('batch', texte, chemin);
const genre = (chemin) => { const { layer, kind } = classer(chemin, 'batch', bat('echo x', chemin)); return `${layer}/${kind}`; };
// Ce qu'un script placé dans tools/ cite, parmi ces fichiers.
const FICHIERS = { 'tools/b.bat': 'echo', 'tools/c.cmd': 'echo', 'tools/lib/d.bat': 'echo', 'tools/p.py': 'x = 1', 'tools/n.js': 'n()', 'tools/w.ps1': '1', 'tools/s.sh': ':', 'racine.bat': 'echo' };
const cites = (t, script) => liens(modele(t, { ...FICHIERS, 'tools/a.bat': script })).filter((l) => l.startsWith('tools/a.bat >')).map((l) => l.slice(14));

test('Batch : fonctions et décisions, hors messages et commentaires', () => {
  const e = bat(String.raw`@echo off
rem if exist x call :faux
:: for %%a in (1) do echo && echo
REM ^
if "%~1"=="" goto fin
@if not exist "a b" (
  echo if x ^&^& y
) else if /i %A% == b (
  call :outil 1
) else echo "a && b"
for %%f in (*.txt) do (
  if errorlevel 1 exit /b 1
)
for /f "tokens=1,* delims==" %%a in ('type x.txt') do @echo %%a
a.exe && b.exe || c.exe
call :Outil 2 & call :absente
goto :eof
:outil
exit /b 0
:fin
`.replaceAll('\n', '\r\n'));
  assert.equal(e.fonctions, 1, 'seule une étiquette appelée est une fonction');
  assert.equal(e.branchements, 8, 'quatre if, deux for, && et ||');
});

test('Batch : appels, y compris vers une autre langue', (t) => {
  const cas = {
    'call b.bat': 'tools/b.bat', 'CALL B': 'tools/b.bat', 'call c': 'tools/c.cmd', 'call "%~dp0b.bat" 1 2 >nul 2>&1': 'tools/b.bat', 'b.bat': 'tools/b.bat', '.\\b': 'tools/b.bat', '@call lib\\d.bat': 'tools/lib/d.bat',
    '"%~dp0lib\\d.bat" %*': 'tools/lib/d.bat', '"%~dp0\\b.bat"': 'tools/b.bat', 'call %~dp0..\\racine.bat': 'racine.bat', 'call tools\\b.bat': 'tools/b.bat', 'cd /d "%~dp0"\r\ncall b.bat\r\n': 'tools/b.bat',
    'cd /d "%~dp0.."\ncall tools\\b.bat': 'tools/b.bat', 'cd..\ncall tools\\b.bat': 'tools/b.bat', 'pushd C:\\tmp\npopd\ncall b.bat': 'tools/b.bat', 'pushd "%~dp0lib" && call d.bat': 'tools/lib/d.bat', 'cd %~dp0lib & d.bat': 'tools/lib/d.bat',
    'set ICI=%~dp0\ncall "%ICI%b.bat"': 'tools/b.bat', 'set "ICI=%~dp0"\nset "ICI=%ICI:~0,-1%"\ncall "%ICI%\\b.bat"': 'tools/b.bat', 'set "D="\nset "D=%~dp0lib"\ncall "!D!\\d.bat"': 'tools/lib/d.bat', 'set S=b.bat\ncall %S%': 'tools/b.bat',
    'for %%I in ("%~dp0..") do set "R=%%~fI"\ncall "%R%\\racine.bat"': 'racine.bat', 'call "%CD%\\b.bat"': 'tools/b.bat', 'python "%~dp0p.py" 6': 'tools/p.py', 'py -3 p.py': 'tools/p.py', '"%PYTHON_EXE%" -u p.py': 'tools/p.py',
    'set PY=python\nif exist x set PY=x\\python.exe\n%PY% p.py': 'tools/p.py', '"C:\\Program Files\\nodejs\\node.exe" n.js': 'tools/n.js', 'powershell -NoProfile -ExecutionPolicy Bypass ^\r\n  -File "%~dp0w.ps1" -X': 'tools/w.ps1',
    'PowerShell.exe -ep bypass -file %~dp0w.ps1': 'tools/w.ps1', 'bash s.sh': 'tools/s.sh', 'python "%~dpn0.py"\npython p.py': 'tools/p.py', 'start "" b.bat': 'tools/b.bat', 'start "Titre" /min /d "%~dp0" python p.py': 'tools/p.py',
    'start /b cmd /c "call b.bat 1"': 'tools/b.bat', 'cmd /c b.bat': 'tools/b.bat', '%COMSPEC% /d /c python p.py': 'tools/p.py', 'if exist b.bat call b.bat': 'tools/b.bat', 'if not "%A%"=="1" (call b.bat) else (echo b)': 'tools/b.bat',
    'if /i %A% EQU 3 b.bat': 'tools/b.bat', 'for %%f in (1 2) do call b.bat %%f': 'tools/b.bat', "for /f %%i in ('python p.py') do set X=%%i": 'tools/p.py', 'for /f "usebackq" %%i in (`b.bat`) do echo %%i': 'tools/b.bat',
    'x.exe || (\n  echo raté\n  call b.bat\n)': 'tools/b.bat', 'echo o | call b.bat': 'tools/b.bat', 'uv run p.py': 'tools/p.py', 'python -m pytest p.py::test_a': 'tools/p.py',
  };
  for (const [s, vers] of Object.entries(cas)) assert.deepEqual(cites(t, s), [`${vers} call`], s);
});

test('Batch : un chemin incertain ne fait pas de lien', (t) => {
  for (const s of [
    'call %1', 'call "%~1\\b.bat"', 'call "%~dp1b.bat"', 'call "%INCONNU%\\b.bat"', 'call C:\\b.bat', 'cd C:\\tmp\ncall b.bat', 'cd %1\ncall b.bat', 'popd\ncall b.bat', 'set D=%~dp0\nset D=C:\\x\\\ncall "%D%b.bat"', 'set /p F=\ncall %F%',
    'set /p "F=b.bat"\ncall %F%', 'for %%f in (*.bat) do call %%f', 'for %%f in (b.bat x) do call %%f', 'for /r %%f in (b.bat) do call %%f', 'echo call b.bat', 'echo. & rem call b.bat', ':: call b.bat', 'title b.bat', 'echo x > b.bat', 'echo x >> "%~dp0b.bat"',
    'copy b.bat C:\\tmp', 'type "%~dp0b.bat"', 'if exist b.bat echo x', 'call absent.bat', 'call :b.bat', 'goto b.bat', 'start "b.bat"', 'cmd /c echo b.bat', 'cmd /?', 'call "%ICI:x=y%b.bat"', 'node -e "b.bat"', 'call set X=b.bat',
  ]) assert.deepEqual(cites(t, s), [], s);
  // Lancé de la racine ou de son dossier : deux fichiers possibles.
  assert.deepEqual(liens(modele(t, { 'x.bat': 'echo', 'd/x.bat': 'echo', 'd/a.bat': 'call x.bat' })), []);
});

test('Batch : un chemin absolu ne mène qu’à un fichier du projet', (t) => {
  const m = modele(t, (racine) => ({ 'b.bat': 'echo', 'a.bat': `call "${path.join(racine, 'b.bat').toUpperCase()}"\ncall "${path.join(racine, '..', 'hors.bat')}"\n` }));
  if (/^[a-z]:/i.test(process.cwd())) assert.deepEqual(liens(m), ['a.bat > b.bat call']);
});

test('Batch : désigné par un autre langage', (t) => {
  assert.deepEqual(liens(modele(t, {
    'x.bat': 'echo', 'scripts/y.cmd': 'echo', 'a.js': "import path from 'node:path';\nspawn('cmd', ['/c', path.join(__dirname, 'x.bat')]);\nconst S = path.join(RACINE, 'scripts', 'y.cmd');\n",
    'b.py': 'import os\nM = os.path.join(os.path.dirname(__file__), "x.bat")\n', 'c.sh': 'cmd //c scripts/y.cmd\n"$(dirname "$0")/x.bat"\n', 'd.ps1': '& "$PSScriptRoot\\x.bat"\ncmd /c "scripts\\y.cmd 1"\n',
  })), ['a.js > scripts/y.cmd path', 'a.js > x.bat path', 'b.py > x.bat path', 'c.sh > scripts/y.cmd call', 'c.sh > x.bat call', 'd.ps1 > scripts/y.cmd call', 'd.ps1 > x.bat call']);
});

test('Batch : classement, appels réseau et SQL', (t) => {
  assert.equal(genre('bin/deploie.cmd'), 'server/functions');
  assert.equal(genre('bin/test-envoi.bat'), 'server/test');
  assert.equal(genre('tests/lance.bat'), 'server/test');
  assert.equal(bat('curl -s u\nif x==x curl.exe u\necho curl\n"C:\\bin\\scp.exe" a b').externes, 3);
  const tables = (s) => (bat(s).citations || []).map((c) => c[0]);
  for (const s of ['set "Q=SELECT id FROM clients WHERE id = 1"', 'sqlcmd -Q "SELECT id FROM clients WHERE id = 1"', 'echo SELECT id FROM clients WHERE id = 1; | mysql.exe base']) assert.ok(tables(s).includes('clients'), s);
  assert.deepEqual(tables('echo SELECT id FROM clients WHERE id = 1'), [], 'un message n’est pas une requête');
  // Un script ne décide pas du côté du JavaScript voisin.
  const couche = (x) => x.elements.find((e) => e.path === 'outil/a.js').layer;
  assert.equal(couche(modele(t, { 'outil/a.js': 'a()', 'outil/b.bat': 'echo', 'outil/c.cmd': 'echo' })), couche(modele(t, { 'outil/a.js': 'a()' })));
});

// Même exigence que pour les autres langues (analyseur.test.js) : le temps reste proportionnel à la taille.
test('Batch : linéaire sur les fichiers mal formés ou très chargés', () => {
  const unites = ['"', '""', '^', '^\n', '^\r\n', '%', '%%', '%a', '%a%', '%a:', '%a:~0,-1%', '%~', '%~dp0', '%~dp0..\\', '%~a', '%0', '%1', '%%a', '%%~fa', '!', '!a!', '!a', '(', ')', '()', '(\n', ')\n', '&', '&&', '| ', '||', '> ', '2>&1 ', '>>a ', '< ', '@', ':', ':a\n', '::', ': ', 'rem ', 'rem\n', 'rem a\n',
    'if ', 'if a ', 'if a==b ', 'if not ', 'if exist a ', 'if a==b (', 'else ', ') else (', 'for ', 'for do ', 'for %%a in (', 'for %%a in (a) do ', "for /f %%a in ('a", "for /f %%a in ('a') do ", 'do ', 'set ', 'set a', 'set a=', 'set "a=', 'set a=%a%b\n', 'set a=%a%%a%\n', 'set "a=%~dp0"\n',
    'cd a\n', 'cd ..\n', 'pushd a\n', 'popd\n', 'call ', 'call :a\n', 'call a\n', 'start ', 'start "" a\n', 'start /d a ', 'cmd /c ', '/c ', 'cmd /c a\n', 'uv run ', 'python -W ', 'python a\\b.py\n', '--python ', 'mysql ', '.bat ', "'", '`', '=', ',', ';', '\\', 'é', ' ', '\n', '\r\n'];
  for (const tete of ['', `set "a=%~dp0${'b\\'.repeat(120)}"\ncall x `, 'cmd /c "', 'mysql ']) for (const u of unites) {
    const texte = tete + u.repeat(Math.ceil(100000 / u.length)), debut = performance.now();
    bat(texte, 'd/a.bat');
    const ms = performance.now() - debut;
    assert.ok(ms < 2500, `« ${u} » : ${Math.round(ms)} ms`);
  }
});
