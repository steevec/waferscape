// Places des noms de modules autour du wafer : où poser chaque nom, et lesquels retirer quand tout ne tient pas.
// Sans DOM ni three.js : se calcule et se teste hors navigateur (scripts/etiquettes.test.js).
// Un nom affiché se lit en entier : il ne touche ni un autre nom, ni un panneau, ni le bord de la fenêtre. Celui
// qui ne trouve aucune place est retiré ; son module reste accessible par la fiche de ses bâtiments.

// Rayons essayés le long de l'axe du secteur : 0 est le bord du wafer, puis vers l'extérieur ; les derniers
// reviennent vers l'intérieur, où le nom couvre la ville : en dernier recours seulement.
export const RAYONS = 9, INTERIEURS = 6;
const PROCHES = 4;
// Décalages de côté, en largeurs et en hauteurs du nom ; le trait de rappel le relie alors à son secteur.
const COTES = [[-0.6, 0], [0.6, 0], [0, -1.4], [0, 1.4], [-0.6, -1.4], [0.6, -1.4], [-0.6, 1.4], [0.6, 1.4], [-1.1, 0], [1.1, 0], [0, -2.8], [0, 2.8]];
const suite = (debut, fin) => Array.from({ length: fin - debut }, (_, i) => debut + i);
const axe = (rayons) => rayons.map((k) => [k, 0, 0]), cotes = (rayons) => rayons.flatMap((k) => COTES.map(([dx, dy]) => [k, dx, dy]));
const pres = suite(0, PROCHES), loin = suite(PROCHES, RAYONS), dedans = suite(RAYONS, RAYONS + INTERIEURS);
// Toutes les places, de la meilleure à la pire : [rayon, décalage en largeurs, décalage en hauteurs].
export const PLACES = [...axe(pres), ...cotes(pres), ...axe(loin), ...cotes(loin), ...axe(dedans), ...cotes(dedans)];

// Vide demandé autour d'un nom (px). Un nom garde sa place tant qu'il a RESTER ; il n'en prend une meilleure, ou
// ne reparaît après un retrait, qu'avec REVENIR : sinon il saute ou clignote à chaque image d'une rotation.
const RESTER = 1, PRENDRE = 4, REVENIR = 14;
const BORD = 4;
// Décalage (px) qui ramène [debut, debut + taille] dans la fenêtre, d'au plus la moitié de la taille : le nom
// touche encore son point d'ancrage.
const glisser = (debut, taille, fenetre) => {
  const voulu = debut < BORD ? BORD - debut : Math.min(0, fenetre - BORD - taille - debut);
  return Math.max(-taille / 2, Math.min(taille / 2, voulu));
};

// noms : [{ l, h, priorite, poids, place, ancre(k) }]. `ancre` rend le point [x, y] de l'écran pour un rayon, ou null
// derrière la caméra ; `place` est le rang gardé du calcul précédent dans PLACES, -1 pour un nom retiré, absent au
// premier calcul. La priorité la plus haute est servie d'abord, puis le poids le plus fort.
// obstacles : rectangles { x, y, l, h } des panneaux.
// Rend, dans l'ordre reçu, { place, x, y, l, h } (coin haut gauche) ou null pour un nom retiré.
export function placerNoms({ noms, largeur, hauteur, obstacles = [] }) {
  const prises = obstacles.slice(), poses = noms.map(() => null);
  const libre = (x, y, l, h, air) => {
    for (const p of prises) if (x < p.x + p.l + air && p.x < x + l + air && y < p.y + p.h + air && p.y < y + h + air) return false;
    return true;
  };
  const ordre = noms.map((_, i) => i).sort((a, b) => (noms[b].priorite || 0) - (noms[a].priorite || 0) || (noms[b].poids || 0) - (noms[a].poids || 0) || a - b);
  for (const i of ordre) {
    const { l, h, place: avant = 0, ancre } = noms[i], ancres = [];
    for (let n = 0; n < PLACES.length; n++) {
      const [k, dx, dy] = PLACES[n], a = ancres[k] === undefined ? (ancres[k] = ancre(k)) : ancres[k];
      if (!a) continue;
      const x0 = a[0] + dx * l - l / 2, y0 = a[1] + dy * h - h / 2;
      const x = x0 + glisser(x0, l, largeur), y = y0 + glisser(y0, h, hauteur);
      if (x < 0 || y < 0 || x + l > largeur || y + h > hauteur) continue;
      if (!libre(x, y, l, h, avant < 0 || n < avant ? REVENIR : n === avant ? RESTER : PRENDRE)) continue;
      prises.push(poses[i] = { place: n, x, y, l, h });
      break;
    }
  }
  return poses;
}

// Modules à nommer d'abord : celui qu'on a isolé, celui du bâtiment choisi, puis ceux qui lui sont liés.
export function prioritesDe(model, filtre, choix) {
  const rangs = new Map(), noter = (module, rang) => { if (module && module !== '*' && !(rangs.get(module) >= rang)) rangs.set(module, rang); };
  if (choix) {
    const voisins = new Set();
    for (const { from, to } of model.links || []) { if (from === choix.id) voisins.add(to); else if (to === choix.id) voisins.add(from); }
    for (const e of model.elements) if (voisins.has(e.id)) noter(e.module, 1);
    noter(choix.module, 2);
  }
  if (filtre?.type === 'module') noter(filtre.valeur, 3);
  return rangs;
}
