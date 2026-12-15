// Mise en écoute du serveur local, utilisée par bin/waferscape.js.
// Un démarrage impossible dit la vérité au lieu de terminer sur une pile d'appels :
//   - port tenu par un autre Waferscape  → on rouvre sa page (code 0) ;
//   - port tenu par un autre programme   → « occupé par un autre programme » (code 1), rien n'est ouvert ;
//   - port refusé par le système         → message et parade (code 2).
// Et avec --arret-seul : la page ouverte tient une connexion sur /api/flux, le serveur
// s'arrête quand la dernière se ferme.
import http from 'node:http';

const LIMITE = 1048576; // octets lus dans /api/model : le programme inconnu peut envoyer n'importe quoi.

function annonceWaferscape(corps) {
  try { return String(JSON.parse(corps).format).startsWith('waferscape/'); }
  catch { return /"format"\s*:\s*"waferscape\//.test(corps); } // modèle plus gros que LIMITE
}

// Dit si c'est un Waferscape qui répond sur le port : sa réponse à /api/model annonce « waferscape/<version> ».
// Pas de réponse, ou réponse illisible, sous `delai` ms : ce n'en est pas un.
export function estWaferscape(port, delai = 1500) {
  return new Promise((resolve) => {
    let fini = false;
    const clore = (oui) => { if (!fini) { fini = true; clearTimeout(expiration); resolve(oui); } };
    const requete = http.get({ host: '127.0.0.1', port, path: '/api/model' }, (res) => {
      let morceaux = [], taille = 0;
      res.on('data', (morceau) => {
        taille += morceau.length;
        if (taille > LIMITE) { res.destroy(); clore(annonceWaferscape(Buffer.concat(morceaux).toString())); return; }
        morceaux.push(morceau);
      });
      res.on('end', () => clore(annonceWaferscape(Buffer.concat(morceaux).toString())));
      res.on('error', () => clore(false));
    });
    const expiration = setTimeout(() => { requete.destroy(); clore(false); }, delai);
    requete.on('error', () => clore(false));
  });
}

function refus(err, port) {
  const relance = port < 65535 ? `Relance avec --port ${port + 1}.` : 'Relance avec un autre port.';
  if (err.code !== 'EACCES') return [`Waferscape n'a pas pu écouter le port ${port} : ${err.message}`, 2];
  return [process.platform === 'win32'
    ? `Waferscape n'a pas pu écouter le port ${port} : Windows le réserve à ses services.\nPlages réservées : netsh interface ipv4 show excludedportrange protocol=tcp\n${relance}`
    : `Waferscape n'a pas pu écouter le port ${port} : permission refusée (les ports sous 1024 demandent des droits).\n${relance}`, 2];
}

// Écoute sur 127.0.0.1 et rend l'adresse servie. Un échec affiche sa cause et termine le processus.
export function ecouter(server, { port, ouvrir, sortir = (code) => process.exit(code) }) {
  return new Promise((resolve) => {
    server.on('error', async (err) => {
      if (err.code === 'EADDRINUSE' && await estWaferscape(port)) {
        const url = `http://127.0.0.1:${port}/`;
        console.log(`Waferscape tourne déjà : ${url}`);
        ouvrir(url);
        return setTimeout(() => sortir(0), 500);
      }
      const [message, code] = err.code === 'EADDRINUSE'
        ? [`Le port ${port} est occupé par un autre programme. ${port < 65535 ? `Relance avec --port ${port + 1}.` : ''}`.trim(), 1]
        : refus(err, port);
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
