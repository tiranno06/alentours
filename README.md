# Alentours

Que se cache-t-il près d'ici ? Un site pour explorer les environs de n'importe quel endroit de France.

- **Explorer** : prêt. Carte, fiches, carnet de visites (notes et photos), idée de sortie selon la météo.
- **Ma commune**, **Ciel et nature**, **Remonter le temps** : à construire, dans cet ordre.

Aucune clé, aucun compte, aucun traceur. Visites, notes et photos restent sur l'appareil.

## Pour travailler dessus
- Voir le site : `npm run servir`, puis http://localhost:8123
- Contrôles : `npm test` (calculs, puis page ouverte dans un navigateur avec des réponses figées)
- Refaire la liste des monuments, une ou deux fois par an : `python3 outils/monuments.py`
- Conception : `docs/conception.md`

## Sources
IGN (BD TOPO, Plan IGN, photos aériennes), ministère de la Culture (base Mérimée), Wikidata, Wikipédia et Wikimedia Commons, geo.api.gouv.fr, MET Norway.
Bibliothèque de carte : Leaflet (licence BSD). Police : Overpass (licence OFL).
