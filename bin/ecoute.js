import { texte } from '../viewer/langue.js';

// Mise en écoute du serveur local, utilisée par bin/waferscape.js.
// Un démarrage impossible dit la vérité au lieu de terminer sur une pile d'appels :
//   - même projet ou démo de même graine → on rouvre sa page (code 0) ;
//   - port tenu par un Waferscape qui sert un autre projet   → « sert un autre projet » (code 1), rien n'est ouvert ;
//   - port tenu par un autre programme   → « occupé par un autre programme » (code 1), rien n'est ouvert ;
//   - port refusé par le système         → message et parade (code 2).
// Et avec --arret-seul : la page ouverte tient une connexion sur /api/flux, le serveur
// s'arrête quand la dernière se ferme.
import http from 'node:http';

const LIMITE = 1048576; // octets lus dans /api/model : le programme inconnu peut envoyer n'importe quoi.

// Ce qu'annonce le programme du port : un Waferscape ou non (sa réponse à /api/model est au format
// « waferscape/<version> »), et la clé du projet qu'il sert (null pour la démo). Modèle plus gros que
// LIMITE : l'en-tête est lu par motif, `project` vient en tête du JSON.
function identite(corps) {
  try {
    const m = JSON.parse(corps);
    return { waferscape: String(m.format).startsWith('waferscape/'), cle: m.project?.key ?? null, seed: m.project?.seed };
  } catch {
    const projet = /"project"\s*:\s*\{[^}]*\}/.exec(corps)?.[0];
    return { waferscape: /"format"\s*:\s*"waferscape\//.test(corps), cle: projet ? /"key"\s*:\s*"([^"]*)"/.exec(projet)?.[1] ?? null : undefined };
  }
}

// interroger : rend { waferscape, cle, seed } — la graine est absente sur les anciennes démos.
export function interroger(port, delai = 1500) {
  return new Promise((resolve) => {
    let fini = false;
    const clore = (rep) => { if (!fini) { fini = true; clearTimeout(expiration); resolve(rep); } };
    const requete = http.get({ host: '127.0.0.1', port, path: '/api/model', headers: { 'x-waferscape-sonde': '1' } }, (res) => {
      let morceaux = [], taille = 0;
      res.on('data', (morceau) => {
        taille += morceau.length;
        if (taille > LIMITE) { res.destroy(); clore(identite(Buffer.concat(morceaux).toString())); return; }
        morceaux.push(morceau);
      });
      res.on('end', () => clore(identite(Buffer.concat(morceaux).toString())));
      res.on('error', () => clore({ waferscape: false }));
    });
    const expiration = setTimeout(() => { requete.destroy(); clore({ waferscape: false }); }, delai);
    requete.on('error', () => clore({ waferscape: false }));
  });
}

// Dit si c'est un Waferscape qui répond sur le port : sa réponse à /api/model annonce « waferscape/<version> ».
// Pas de réponse, ou réponse illisible, sous `delai` ms : ce n'en est pas un.
export function estWaferscape(port, delai) {
  return interroger(port, delai).then((rep) => rep.waferscape);
}

function relancer(port) {
  return port < 65535
    ? texte(`Try again with --port ${port + 1}.`, `Relance avec --port ${port + 1}.`)
    : texte('Try another port.', 'Relance avec un autre port.');
}

function refus(err, port) {
  const relance = relancer(port);
  const prefixe = texte(`Waferscape could not listen on port ${port}: `, `Waferscape n'a pas pu écouter le port ${port} : `);
  if (err.code !== 'EACCES') return [`${prefixe}${err.message}`, 2];
  return [process.platform === 'win32'
    ? `${prefixe}${texte('Windows reserves this port for its services.\nReserved ranges:', 'Windows le réserve à ses services.\nPlages réservées :')} netsh interface ipv4 show excludedportrange protocol=tcp\n${relance}`
    : `${prefixe}${texte('permission denied (ports below 1024 require privileges).', 'permission refusée (les ports sous 1024 demandent des droits).')}\n${relance}`, 2];
}

function convient(servi, attendu) {
  if (!attendu) return true;
  if (attendu.seed === undefined) return servi.cle === attendu.cle;
  // Une ancienne démo sans graine annoncée ne garantit pas la ville demandée.
  return servi.cle === null && servi.seed === attendu.seed;
}

function conflit(port, servi, attendu, relance) {
  if (servi.cle === null) {
    if (attendu.seed !== undefined && servi.seed !== undefined) {
      return texte(`Waferscape is serving the demo with a different seed on port ${port}. ${relance}`, `Waferscape sert la démo avec une autre graine sur le port ${port}. ${relance}`);
    }
    return texte(`Waferscape is serving the demo on port ${port}. ${relance}`, `Waferscape sert la démo sur le port ${port}. ${relance}`);
  }
  return texte(`Port ${port} is in use by Waferscape serving another project. ${relance}`, `Le port ${port} est tenu par un Waferscape qui sert un autre projet. ${relance}`);
}

// Écoute sur 127.0.0.1 et rend l'adresse servie. Un échec affiche sa cause et termine le processus.
export function ecouter(server, { port, ouvrir, attendu, sortir = (code) => process.exit(code) }) {
  return new Promise((resolve) => {
    server.on('error', async (err) => {
      const servi = err.code === 'EADDRINUSE' ? await interroger(port) : null;
      if (servi?.waferscape && convient(servi, attendu)) {
        const url = `http://127.0.0.1:${port}/`;
        console.log(texte(`Waferscape is already running: ${url}`, `Waferscape tourne déjà : ${url}`));
        ouvrir(url);
        return setTimeout(() => sortir(0), 500);
      }
      const relance = relancer(port);
      const [message, code] = servi?.waferscape
        ? [conflit(port, servi, attendu, relance), 1]
        : err.code === 'EADDRINUSE' ? [texte(`Port ${port} is in use by another program. ${relance}`, `Le port ${port} est occupé par un autre programme. ${relance}`), 1] : refus(err, port);
      console.error(message);
      sortir(code);
    });
    server.listen(port, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}/`));
  });
}

// Arrêt seul : la page tient une connexion ouverte sur /api/flux (viewer/main.js) ; tant qu'il y en a une,
// le serveur reste. La dernière fermée (onglet fermé), il sort `delai` ms plus tard — une page rouverte
// dans l'intervalle l'annule. Le délai couvre l'onglet laissé en arrière-plan, que le navigateur ne réveille
// pas à la seconde.
export function createVeille(delai, sortir = () => process.exit(0)) {
  let ouvertes = 0, minuteur = null;
  const armer = () => { clearTimeout(minuteur); if (!ouvertes) minuteur = setTimeout(sortir, delai); };
  return {
    demarrer: armer,
    tenir(res) {
      ouvertes++;
      clearTimeout(minuteur); // une page est ouverte : plus aucun arrêt programmé
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      res.write(': waferscape\n\n');
      res.on('close', () => { ouvertes--; armer(); });
    },
  };
}
