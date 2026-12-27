# Alentours

Que se cache-t-il près d'ici ? Un site pour explorer les environs de n'importe quel endroit de France.

- **Explorer** : prêt. Carte, fiches, carnet de visites (notes et photos), idée de sortie selon la météo.
- **Remonter le temps** : images de 1950, du 19e et du 18e siècle sur le relief ; la suite reste à construire.
- **Ma commune** : eau du robinet, prix des logements, comptes de la mairie ; résumé des risques à venir.
- **Ciel et nature** : à construire.

Aucune clé, aucun compte, aucun traceur. Visites, notes et photos restent sur l'appareil.

## Pour travailler dessus
- Voir le site : `npm run servir`, puis http://localhost:8123
- Contrôles : `npm test` (calculs, puis page ouverte dans un navigateur avec des réponses figées)
- Refaire la liste des monuments, une ou deux fois par an : `python3 outils/monuments.py`
- Conception : `docs/conception.md`

## Sources
IGN (BD TOPO, Plan IGN, photos aériennes), ministère de la Culture (base Mérimée), Wikidata, Wikipédia et Wikimedia Commons, geo.api.gouv.fr, MET Norway.
Bibliothèque de carte : Leaflet (licence BSD). Vue en relief : three.js (licence MIT). Police : Manrope (licence OFL). Images de la Terre : NASA.
