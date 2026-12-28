import assert from 'node:assert/strict';
import test from 'node:test';
import { declarations } from '../analyzer/scan.js';

test('fiche : déclarations dans l’ordre du fichier, sans commentaires ni fonctions imbriquées', () => {
  const texte = '\uFEFF// function faux() {}\r\nconst lire = () => {};\r\nclass Page {\n  ouvrir() {}\n  fermer = () => {};\n}\nfunction agir() { function interne() {} }';
  for (const ext of ['js', 'TS']) assert.deepEqual(declarations('test.' + ext, texte), [
    { nom: 'lire', ligne: 2, genre: 'fonction' },
    { nom: 'Page', ligne: 3, genre: 'type' },
    { nom: 'ouvrir', ligne: 4, genre: 'methode' },
    { nom: 'fermer', ligne: 5, genre: 'methode' },
    { nom: 'agir', ligne: 7, genre: 'fonction' },
  ]);
});

test('fiche : les scripts intégrés gardent leurs numéros de ligne dans la page', () => {
  const page = '<!-- <script>function faux() {}</script> -->\n<script>function a() {}</script>\n\n<p>Texte</p>\n<script>\nclass B {}\n</script>';
  for (const ext of ['html', 'vue', 'svelte']) assert.deepEqual(declarations('page.' + ext, page), [
    { nom: 'a', ligne: 2, genre: 'fonction' }, { nom: 'B', ligne: 6, genre: 'type' },
  ]);
});

test('fiche : types et méthodes des autres langages, noms et lignes des scripts', () => {
  for (const [ext, code, nom] of [
    ['py', 'class Vue:\n    def créer(self): pass', 'créer'],
    ['php', '<?php class Vue {\n public function créer() {} }', 'créer'],
    ['cs', 'class Vue {\n public void Créer() {} }', 'Créer'],
    ['dart', 'class Vue {\n void lire() {} }', 'lire'],
    ['ps1', 'class Vue {\n [void] créer() {}\n}', 'créer'],
  ]) assert.deepEqual(declarations('vue.' + ext, code), [
    { nom: 'Vue', ligne: 1, genre: 'type' },
    { nom, ligne: 2, genre: 'methode' },
  ], ext);
  for (const [ext, code] of Object.entries({
    bat: 'call :lire\n:Lire\nexit /b\n:Ignoree', sh: '# test\nLire() { :; }', ps1: '# test\nfunction Lire {}',
  })) assert.deepEqual(declarations('script.' + ext, code), [{ nom: 'Lire', ligne: 2, genre: 'fonction' }], ext);
  for (const ext of ['css', 'razor', 'sql']) assert.deepEqual(declarations('x.' + ext, 'function test() {}'), []);
  assert.deepEqual(declarations('x.dart', 'void créer() {}'), [], 'pas de suffixe isolé');
});
