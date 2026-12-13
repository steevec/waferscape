# Essai de composants 3D

La démo fonctionne sans fichier supplémentaire. Pour essayer tes propres pièces,
place les fichiers GLB autonomes dans `viewer/models/`, puis recharge la page.
Ces fichiers locaux sont exclus de Git.

| Fichier | Élément représenté | Pièce de l’essai |
|---|---|---|
| `class.glb` | Classe PHP | Radiateur à ailettes |
| `component.glb` | Composant JS | Banc mémoire |
| `page.glb` | Page | Puce à capot |
| `table.glb` | Table de 18 colonnes ou plus | Batterie de condensateurs |

Utilise des maillages statiques, axe Y vers le haut, avec une texture de couleur
intégrée. La visionneuse centre chaque pièce, pose sa base sur le socle et adapte
sa plus grande dimension horizontale à la taille du bâtiment, sans déformation.
Elle partage les géométries entre exemplaires. Le nombre de triangles à dessiner
augmente avec le nombre d’exemplaires.

Une pièce absente ou illisible garde son bâtiment procédural. Pour comparer à
cadrage identique, ouvre `/?vue=proche` puis `/?vue=proche&modeles=0`.
