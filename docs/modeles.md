# Essai de composants 3D

La démo fonctionne sans fichier supplémentaire. Pour essayer tes propres pièces,
place les fichiers GLB autonomes dans `viewer/models/`, puis recharge la page.
Ces fichiers locaux sont exclus de Git.

| Fichier | Élément représenté | Pièce de l’essai |
|---|---|---|
| `class.glb` | Classe | Radiateur à ailettes |
| `component.glb` | Composant | Banc mémoire |
| `page.glb` | Page / vue | Puce à capot |
| `table.glb` | Table de 18 colonnes ou plus | Batterie de condensateurs |

Utilise des maillages statiques, axe Y vers le haut, avec une texture de couleur
intégrée. La visionneuse centre chaque pièce, pose sa base sur le socle et adapte
sa plus grande dimension horizontale à la taille du bâtiment, sans déformation.
Un long fichier étire la pièce en hauteur (×0,75 jusqu’à 150 lignes, ×1 à 300,
×1,35 à partir de 790). Si le bâtiment a une cour (voir plus bas), la pièce
rétrécit de deux bandes. Elle partage ses géométries entre exemplaires. Le nombre
de triangles à dessiner augmente avec le nombre d’exemplaires.

Même avec les pièces, environ trois bâtiments sur huit prennent une silhouette
procédurale (`viewer/silhouettes.js`), pour qu’un quartier ne répète pas la même
pièce. Chaque genre a quatre silhouettes en plus du bâtiment d’origine. Le tirage
dépend de l’identifiant de l’élément et ne change pas d’un lancement à l’autre.

La quatrième silhouette reprend les formes de la carte mère. Les classes ont
deux puces jumelles, les fonctions des caloducs, les routes un répartiteur et
les modèles des tiroirs de stockage. Les tests portent des sondes, les tables
des alvéoles, les pages un objectif, les composants un quartz et les feuilles
de style des guides lumineux. Ces formes sont aussi disponibles sans GLB.

Une pièce absente ou illisible garde son bâtiment procédural. Pour comparer à
cadrage identique, ouvre `/?vue=proche` puis `/?vue=proche&modeles=0`.

## Annexes : ce que disent la cour et le toit

Chaque bâtiment porte les équipements que réclame son code, qu’il soit une pièce
3D ou un bâtiment procédural (`viewer/annexes.js`). Leur nombre suit la mesure :
plus il y en a, plus le trait est marqué. Leurs voyants prennent la couleur du
lien qui correspond (SQL, HTTP, clés étrangères) ou celle du genre.

| Équipement | Il dit que le fichier… | Où | Combien |
|---|---|---|---|
| Cuves (réservoirs blancs) | parle SQL (classe, modèle), ou est une table de 10 000 lignes ou plus | cour | une dès la première requête, une de plus par palier de ×4 (quatre au plus) ; une à trois pour le volume |
| Conduits | a quatre requêtes SQL ou plus (classe) | cour | un à trois |
| Silos (trois cellules) | cite des tables (modèle) | cour | un par table, trois au plus |
| Parabole | fait des requêtes réseau (page, composant) | toit, ou cour | une, deux dès quatre |
| Pylône | appelle dehors (classe) | toit | une, deux dès quatre appels |
| Capteurs | touche au DOM, ou lit des événements (composant) | cour, devant | un à trois, plus un pour les événements |
| Bornes | expose des routes, ou une table a des clés étrangères | cour, devant | une à quatre chacune |
| Balises | contient des tests | cour, devant | une, deux dès vingt tests |
| Panneaux lumineux | est une feuille de style | cour, devant | un, deux dès 350 lignes |
| Cheminées | est un fichier de fonctions | toit | une, deux dès dix fonctions |
| Climatiseuses | est complexe (0,5 ou plus) ou compte huit méthodes ou plus | toit | une à trois |

- **Cour** : un bâtiment qui a des équipements de cour monte sur un socle gris,
  plus large que lui. Plus le fichier est complexe, plus le socle est haut. Une
  fois sur deux le bâtiment se colle à l’arrière de la parcelle et la cour
  s’étale devant, côté rue ; sinon elle fait le tour.
- **Toit** : les équipements de toit se posent sur les parties bien horizontales
  de la pièce. Ceux qui ne tiennent pas descendent dans la cour. Sur un composant
  procédural (banc de mémoire, sans toit libre), tout va en cour. Sur une page
  aussi : c’est une puce (à capot, ou sur son cadre avec une pièce 3D), elle
  reste à découvert et ses paraboles comme ses climatiseuses l’entourent.
- **Limites** : sept au plus en cour, quatre au plus sur le toit. Au-delà, le
  surplus n’est pas dessiné.
- **Coût** : les équipements d’une même sorte et d’une même couleur se dessinent
  en un seul appel, pour toute la ville.
- **Survol et clic** sur un équipement : ils visent le bâtiment qui le porte. La
  fiche ouverte embrase ses équipements avec lui.

Ces équipements sont dessinés par la visionneuse, pas contenus dans les pièces :
une pièce n’a pas besoin de les prévoir.

## Variantes liées au code

La première règle satisfaite dans `viewer/variants.js` donne le nom de la pièce.
Par exemple, une classe avec des appels externes prend `class_api`, même si
elle contient aussi du SQL. Le survol indique la mesure déterminante.
Le serveur cherche d’abord `viewer/models/<nom>.glb`, puis
`assets-src/variantes/<nom>/<nom>_trellis.glb`. Recharge la page après une
génération. Sans variante exploitable, le modèle générique reste disponible,
puis la géométrie procédurale. Les pièces ne sont pas incluses dans Git.

Les profils suivants couvrent notamment les deux cas les plus fréquents sur dix
projets analysés (33 165 fichiers sans fonction et 3 728 classes simples).
Voici les pièces essayées localement au 28/12/2026.

| Pièce | Élément représenté | Mesure déterminante | Modèle et nombre de triangles |
|---|---|---|---|
| `functions_script` | Fichier de fonctions sans aucune : gabarit, script, configuration | `functions` à 0 | cartouche basse, 11 918 faces |
| `class_plain` | Classe simple | Moins de 12 méthodes, moins de deux requêtes SQL et aucun appel externe | Boîtier blanc, 24 817 |
| `class_api` | Classe qui appelle un service externe | Au moins un appel | Tours à barrettes, 24 856 |
| `class_complex` | Groupe de classes hors profils API et SQL | Au moins 12 méthodes au total | Processeur, 24 840 |
| `functions_many` | Groupe de fichiers de fonctions | Au moins dix fonctions au total | Radiateur, 24 864 |
| `model_dense` | Modèle | Au moins 12 requêtes SQL | Blocs gris, 23 838 |
| `model_light` | Modèle | Une à onze requêtes SQL | Condensateurs, 21 826 |

Les repères procéduraux de `viewer/silhouettes.js` priment sur les GLB.
À partir de 12 méthodes par classe ou de dix fonctions par fichier, la ville dessine
elle-même le processeur ou le radiateur. Pour voir les deux GLB correspondants,
ouvre un projet de plus de 400 éléments. Un groupe peut atteindre le seuil en
total tout en restant en dessous en moyenne, par exemple deux classes de six méthodes.
Le disque au cœur du wafer reste procédural.

Neuf profils acceptent une seconde pièce, nommée `<nom>_b` et rangée comme la première.
Parmi les bâtiments qui gardent une pièce 3D, un tirage stable par identifiant choisit
la seconde une fois sur deux. Si elle manque ou ne se charge pas, la visionneuse essaie
la première du profil, puis celle du genre, puis construit le bâtiment procédural.

| Seconde pièce | Élément représenté | Forme testée | Triangles |
|---|---|---|---:|
| `functions_light_b` | Fichier de une à neuf fonctions | Couronne crantée | 17 806 |
| `functions_script_b` | Fichier sans fonction | Barrette à gradins et repères cyan | 11 252 |
| `functions_many_b` | Groupe totalisant au moins dix fonctions | Bloc à deux turbines | 24 934 |
| `page_light_b` | Page de moins de dix accès au DOM | Plaque octogonale à lentille | 14 670 |
| `page_dom_b` | Page de dix accès au DOM ou plus | Cadre à quatre écrans | 23 022 |
| `class_plain_b` | Classe simple | Turbine | 24 814 |
| `component_dom_b` | Composant avec au moins trois accès au DOM, hors profils réseau et événements | Mémoire bleue | 24 813 |
| `routes_edge_b` | Une à sept routes pour un fichier isolé | Couronne de connecteurs | 19 462 |
| `test_light_b` | Un à dix-neuf tests | Tubes à reflets ambrés | 24 842 |

Les dix pièces inspirées de la carte mère (six premières pièces et quatre secondes)
respectent le plafond de 25 000 triangles chacune. Sept ont été simplifiées avec
`gltfpack` 1.3.0 (`-noq -sp -se 0.03` et un rapport `-si` adapté à chaque pièce).
La turbine occupe la place laissée libre par le coffret à poignée écarté.

Sur le bord de chaque secteur, une barre bleue représente un lien entrant
et une barre ambre un lien sortant entre modules, jusqu’à huit par sens.
Ces compteurs décrivent les dépendances du modèle. La cadence des impulsions suit le nombre de références relevées dans le code pour chaque lien (champ `refs`) : elle est déduite du code, pas mesurée pendant l’exécution.

## Mesurer le coût d’une pièce

Avant d’ajouter une pièce, mesure le rendu de la démo avec et sans les modèles :
`SANS_VSYNC=1 node scripts/mesure-rendu.js . 0 <dossier de sortie>` écrit
`mesures-g0.json` (millisecondes par image, appels de dessin, triangles, erreurs
de console), une vue d’ensemble et un gros plan de chaque variante. `REPOS=1` ajoute
les images par seconde et l’occupation du fil principal en activité, au repos et
animations réduites (à lire sans `SANS_VSYNC`). Il demande le
Chrome du poste et le Playwright de Nexa ; il ne fait pas partie du paquet npm.
Compare des mesures prises dans la même session : les millisecondes varient de
20 à 30 % selon la charge du poste, pas les appels ni les triangles.
