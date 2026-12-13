#!/usr/bin/env node
// Waferscape — serveur local de la visionneuse.
//   waferscape --demo            ville de démonstration (données synthétiques)
//   waferscape --port 4173       port d'écoute (défaut 4173)
//   waferscape --no-open         ne pas ouvrir le navigateur
// L'analyse d'un vrai dossier (waferscape <dossier>) arrive avec l'analyseur (phase 2).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { generateDemo } from '../demo/generate-demo.js';
import { profile, variants } from '../viewer/variants.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// three se résout là où npm l'a posé (à côté de nous, ou remonté par npx) : on part de son point d'entrée.
const threeRoot = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three')));

const args = process.argv.slice(2);
const opt = (name) => args.includes(name);
const val = (name, def) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
const port = Number(val('--port', 4173));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream' };

let model = null;
function modelPath(name) {
  const local = path.join(root, 'viewer', 'models', name + '.glb');
  if (!variants.includes(name) || fs.existsSync(local)) return local;
  return path.join(root, 'assets-src', 'variantes', name, name + '_trellis.glb');
}
function getModel() {
  if (!model) model = generateDemo({ seed: Number(val('--seed', 7)) });
  return model;
}

// Sert un fichier sous `base` sans jamais en sortir (chemin normalisé puis comparé à la base).
function serveFrom(base, rel, res) {
  const target = path.normalize(path.join(base, rel));
  if (!target.startsWith(base + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(target, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(target)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = decodeURIComponent(url.pathname);
  if (p === '/' || p === '/index.html') return serveFrom(path.join(root, 'viewer'), 'index.html', res);
  if (p === '/api/model') {
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-cache' });
    const models = [...new Set(getModel().elements.flatMap(e => {
      const { key, base } = profile(e);
      return [key, base];
    }))].filter(name => name && fs.existsSync(modelPath(name)));
    return res.end(JSON.stringify({ ...getModel(), models }));
  }
  const variant = p.match(/^\/viewer\/models\/([a-z_]+)\.glb$/)?.[1];
  if (variants.includes(variant)) return serveFrom(root, path.relative(root, modelPath(variant)), res);
  if (p.startsWith('/viewer/')) return serveFrom(path.join(root, 'viewer'), p.slice(8), res);
  if (p.startsWith('/three/')) return serveFrom(threeRoot, p.slice(7), res);
  res.writeHead(404); res.end('not found');
});

const url = `http://127.0.0.1:${port}/`;
function ouvrir() {
  if (opt('--no-open')) return;
  const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true, windowsHide: true }).unref();
}
// Un deuxième lancement ne plante pas sur un port occupé : il rouvre la page déjà servie.
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') { console.log(`Waferscape tourne déjà : ${url}`); ouvrir(); setTimeout(() => process.exit(0), 500); return; }
  throw err;
});
server.listen(port, '127.0.0.1', () => {
  console.log(`Waferscape : ${url}${opt('--demo') ? ' (démo)' : ''}`);
  ouvrir();
});
