# Plan : socle et onglet Explorer

Conception : `docs/conception.md`. Site statique en modules JavaScript, Leaflet pour la carte, tests avec `node --test` et Playwright.

| Fichier | Rôle |
|---|---|
| `js/calculs.js` | fonctions pures : distances, lecture des réponses, fusion des doublons, météo, idée de sortie |
| `js/reserve.js` | IndexedDB : copies des réponses, carnet (statut, notes, photos), sauvegarde et restauration |
| `js/reseau.js` | `lire(url, {duree})` : copie fraîche, sinon réseau, sinon ancienne copie |
| `js/sources.js` | adresses des sources |
| `js/explorer.js` | l'onglet |
| `js/app.js` | endroit commun, onglets |

1. [x] Calculs, avec tests.
2. [x] Réserve, réseau, sources.
3. [x] Page, style, onglet Explorer.
4. [x] Essai dans un navigateur : réponses figées, puis vraies sources ; ordinateur et téléphone.

**Cas à surveiller, chacun avec un essai** : source en panne ; texte piégé venant d'une source ; recherche lancée pendant une autre ;
lieu visité absent d'une nouvelle recherche ; sauvegarde illisible (rien ne doit être perdu).

**Changement en cours de route** : les monuments ne sont plus demandés à Wikidata par le navigateur (refus constaté). La liste officielle est livrée avec le site (`outils/monuments.py`).
