# WikiTrail

Les options communes à tous les outils excluent les portails et palettes, ou les notes, références et bibliographies. Les préférences sont mémorisées. Le HTML est analysé sans être affiché. Les classes usuelles et les titres de section multilingues sont reconnus ; des balisages particuliers peuvent échapper aux heuristiques. Les infobox et tableaux restent inclus.

Les chemins et le compteur vérifient les liens dans le contenu retenu. Avec des exclusions, les classements deviennent des échantillons explicitement indiqués : 8 articles du rapport initial, au plus 20 pages sources vérifiées par article. Les nombres sont des minimums confirmés, pas des totaux globaux. Zéro ne prouve pas l’absence de tout lien entrant. Un classement global filtré nécessite un index hors ligne.

Les tests utilisent linkedom : lancer `npm ci` puis `npm test` depuis le dossier `wikitrail`. Le site lui-même reste statique et sans dépendance de navigateur supplémentaire.

Interface en français avec 27 éditions de Wikipédia au choix pour explorer les liens de Wikipédia et préparer les speedruns.

Le code de l’application est dans `wikitrail/`. Aucune clé API, aucun compte utilisateur et aucune dépendance npm ne sont nécessaires.

## Lancer

Avec Node.js 22 ou supérieur :

```sh
cd wikitrail
npm start
```

Ouvrir http://127.0.0.1:3000. Pour les tests : `npm test` dans le même dossier.

## Fonctionnalités

- Choix de 27 langues Wikipédia, mémorisé dans le navigateur. Toutes les recherches et les liens utilisent l’édition choisie.
- Mode clair/sombre mémorisé, avec préférence système par défaut.

- Recherche et autocomplétion des articles français, acceptation des URL et résolution des redirections.
- Tirage de deux articles aléatoires.
- Comptage exhaustif paginé des articles distincts pointant vers une page, avec liens via les redirections d’un niveau et déduplication. Les redirections elles-mêmes sont exclues du total.
- Plus court chemin orienté par parcours en largeur bidirectionnel, affichage des étapes cliquables, progression et annulation.

## Exactitude et limites

Le graphe est fourni en direct par l’API MediaWiki (`generator=links` et `list=backlinks`). Les articles de l’espace principal uniquement sont inclus ; les liens de modèles et palettes peuvent être présents. Une redirection automatique ne compte pas comme un clic supplémentaire. L’API de liens entrants suit les redirections d’un niveau. Les modifications simultanées de Wikipédia peuvent changer les résultats pendant une recherche.

Le minimum est établi seulement quand la recherche aboutit. Les calculs sont limités à 600 requêtes, 3 minutes et 100 000 articles découverts. Un calcul interrompu n’est jamais présenté comme un chemin absent ou un minimum établi. Un compteur interrompu affiche un total partiel. Une base locale issue des dumps Wikimedia sera nécessaire pour traiter rapidement toutes les paires d’articles à grande échelle. Cette première version interroge Wikipédia depuis le navigateur (CORS) et nécessite Internet.

Le site est indépendant de Wikimedia. Sources : [liens entrants](https://www.mediawiki.org/wiki/API:Backlinks), [liens sortants](https://www.mediawiki.org/wiki/API:Links).

## Hébergement

Les fichiers de `wikitrail/dist` peuvent être servis sur tout hébergement statique. Le manifeste Sites est dans `wikitrail/.openai/hosting.json`.
