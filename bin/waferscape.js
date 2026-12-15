#!/usr/bin/env node
// Waferscape — serveur local de la visionneuse.
//   waferscape --demo            ville de démonstration (données synthétiques)
//   waferscape --port 4173       port d'écoute (défaut 4173)
//   waferscape --no-open         ne pas ouvrir le navigateur
//   waferscape --arret-seul      s'arrête quand plus aucune page n'est ouverte (lanceur scripts/demo-windows.vbs)
// L'analyse d'un vrai dossier (waferscape <dossier>) arrive avec l'analyseur (phase 2).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { generateDemo } from '../demo/generate-demo.js';
import { createVeille, ecouter } from './ecoute.js';
import { profile, variants } from '../viewer/variants.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// three se résout là où npm l'a posé (à côté de nous, ou remonté par npx) : on part de son point d'entrée.
const threeRoot = path.dirname(path.dirname(createRequire(import.meta.url).resolve('three')));

const args = process.argv.slice(2);
const opt = (name) => args.includes(name);
const val = (name, def) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
// Port d'écoute : entier de 0 à 65535. Une valeur aberrante s'explique en une ligne au lieu de
// sortir une pile d'appels (code de sortie 2 : erreur d'utilisation).
const argPort = String(val('--port', 4173)).trim();
if (!/^\d{1,5}$/.test(argPort) || Number(argPort) > 65535) {
  console.error(`Port invalide : « ${argPort} » (entier de 0 à 65535 attendu).`);
  process.exit(2);
}
const port = Number(argPort);
// Arrêt seul : option du lanceur Windows, qui n'a pas de fenêtre pour arrêter le serveur.
const veille = opt('--arret-seul') ? createVeille(90000) : null;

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

// Réponse courte en clair, pour les refus et les erreurs.
function refuser(res, code, texte) {
  if (res.headersSent) return res.end();
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(texte);
}

// Une requête mal formée reçoit une réponse 4xx et le serveur continue : ni l'analyse de l'adresse,
// ni l'aiguillage ne doivent l'arrêter. Le journal ne reprend pas l'adresse demandée (caractères
// de contrôle) mais la raison du refus.
const server = http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch (err) { console.error(`Requète refusée (400) : ${err.message}`); return refuser(res, 400, 'requête invalide'); }
  // Un octet nul dans le chemin fait jeter fs.readFile au lieu de répondre « introuvable ».
  if (p.includes('\0')) { console.error('Requète refusée (400) : octet nul dans le chemin'); return refuser(res, 400, 'requête invalide'); }
  try {
  if (p === '/' || p === '/index.html') return serveFrom(path.join(root, 'viewer'), 'index.html', res);
  if (p === '/api/model') {
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-cache' });
    const models = [...new Set(getModel().elements.flatMap(e => {
      const { key, base } = profile(e);
      return [key, base];
    }))].filter(name => name && fs.existsSync(modelPath(name)));
    return res.end(JSON.stringify({ ...getModel(), models, ...(veille ? { arretSeul: true } : {}) }));
  }
  if (p === '/api/flux' && veille) return veille.tenir(res);
  const variant = p.match(/^\/viewer\/models\/([a-z_]+)\.glb$/)?.[1];
  if (variants.includes(variant)) return serveFrom(root, path.relative(root, modelPath(variant)), res);
  if (p.startsWith('/viewer/')) return serveFrom(path.join(root, 'viewer'), p.slice(8), res);
  if (p.startsWith('/three/')) return serveFrom(threeRoot, p.slice(7), res);
  res.writeHead(404); res.end('not found');
  } catch (err) { console.error('Requète non servie (500) :', err); refuser(res, 500, 'erreur interne du serveur'); }
});

function ouvrir(url) {
  if (opt('--no-open')) return;
  const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true, windowsHide: true }).unref();
}
// Un port occupé ne plante pas : un autre Waferscape → on rouvre sa page ; autre chose → message (bin/ecoute.js).
const url = await ecouter(server, { port, ouvrir });
veille?.demarrer();
console.log(`Waferscape : ${url}${opt('--demo') ? ' (démo)' : ''}`);
ouvrir(url);
