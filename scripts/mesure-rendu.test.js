import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { promisify } from 'node:util';

// Ces échecs doivent être expliqués avant tout chargement de Playwright.
function mesurer(graine) {
  return promisify(execFile)(process.execPath, ['scripts/mesure-rendu.js', '.', graine, '.', '0'], {
    cwd: new URL('../', import.meta.url), windowsHide: true, timeout: 10000,
  });
}

test('mesure du rendu : refuse une graine invalide ou un port hors limites', async () => {
  for (const graine of ['abc', '1.5', ' ']) {
    await assert.rejects(mesurer(graine), { code: 2, stderr: /Graine invalide/ });
  }
  for (const graine of ['-4391', '61145']) {
    await assert.rejects(mesurer(graine), { code: 2, stderr: /Port invalide/ });
  }
});

test('mesure du rendu : conserve le diagnostic du serveur arrêté avant son URL', async (t) => {
  const occupant = createServer((req, res) => res.end('occupé'));
  occupant.listen(0, '127.0.0.1');
  await once(occupant, 'listening');
  t.after(() => occupant.close());
  const { port } = occupant.address();
  await assert.rejects(mesurer(String(port - 4391)), (erreur) => {
    assert.equal(erreur.code, 1);
    assert.match(erreur.stderr, /occupé par un autre programme|in use by another program/);
    assert.ok(erreur.stderr.includes(`avant l’annonce de l’URL sur le port ${port} (code 1)`));
    return true;
  });
});
