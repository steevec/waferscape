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
Elle partage les géométries entre exemplaires. Le nombre de triangles à dessiner
augmente avec le nombre d’exemplaires.

Une pièce absente ou illisible garde son bâtiment procédural. Pour comparer à
cadrage identique, ouvre `/?vue=proche` puis `/?vue=proche&modeles=0`.

## Variantes liées au code

La première règle satisfaite dans `viewer/variants.js` donne le nom de la pièce.
Par exemple, une classe avec des appels externes prend `class_api`, même si
elle contient aussi du SQL. Le survol indique la mesure déterminante.
Le serveur cherche d’abord `viewer/models/<nom>.glb`, puis
`assets-src/variantes/<nom>/<nom>_trellis.glb`. Recharge la page après une
génération. Sans variante exploitable, le modèle générique reste disponible,
puis la géométrie procédurale. Les pièces ne sont pas incluses dans Git.

Sur le bord de chaque secteur, une barre bleue représente un lien entrant
et une barre ambre un lien sortant entre modules, jusqu’à huit par sens.
Ces compteurs décrivent les dépendances du modèle. La cadence des impulsions suit le nombre de références relevées dans le code pour chaque lien (champ `refs`) : elle est déduite du code, pas mesurée pendant l’exécution.
