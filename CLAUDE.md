# Alentours
- Tout en français (code, commentaires, commits, textes). Le propriétaire est débutant : explications simples.
- Site public et statique, sans robot ni clé. Aucun lien avec les autres projets du propriétaire : ne rien y écrire qui les révèle, ni aucune donnée personnelle (commune comprise).
- Un onglet = un module dans `js/` avec une fonction `montrer(endroit)`, ajouté à `MODULES` dans `js/app.js`.
- Tout texte venu d'une source passe par `esc()`. Une source en panne est nommée à l'écran et ne bloque pas le reste.
- Nouvelle source : `js/sources.js` et la ligne Content-Security-Policy d'`index.html`.
- Wikidata refuse les navigateurs sur machine partagée et limite les lectures : ne pas l'appeler depuis le site, passer par `outils/monuments.py`.
- Avant d'envoyer : `npm test`.
