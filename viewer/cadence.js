// Faut-il redessiner la ville à cette image ? Une ville laissée ouverte occupait le fil principal en
// continu, même sans personne devant (mesure du 24/12/2026 : 85 % sur la démo, 100 % sur un gros projet).
// Sans DOM ni three.js : se teste hors navigateur (scripts/cadence.test.js).

// Sans geste depuis REPOS_MS, la ville passe à CADENCE_REPOS images par seconde. À 20, l'impulsion la plus
// courante avance d'à peu près son diamètre d'une image à l'autre : le trajet reste lisible comme un mouvement.
export const REPOS_MS = 10000, CADENCE_REPOS = 20;
// Le navigateur appelle toutes les 7 à 17 ms, jamais pile à l'heure : sans cette marge, un appel en
// avance d'un rien attendrait le suivant et la cadence tomberait à 15.
const TOLERANCE_MS = 4;

// demande : quelque chose a changé à l'écran (caméra, choix, filtre, fenêtre, texture arrivée).
// calme : le système demande de réduire les animations ; rien ne bouge alors de soi-même, seule une
// demande redessine. Les instants sont en millisecondes, sur la même horloge.
export function fautDessiner({ maintenant, dernierGeste, derniereImage, demande, calme }) {
  if (demande) return true;
  if (calme) return false;
  if (maintenant - dernierGeste < REPOS_MS) return true;
  return maintenant - derniereImage >= 1000 / CADENCE_REPOS - TOLERANCE_MS;
}
