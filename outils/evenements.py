#!/usr/bin/env python3
"""Refait donnees/evenements.json (batailles, sièges, accidents, séismes… ayant un article Wikipédia en français, d'après Wikidata, licence CC0)
et donnees/communes.json (position et population des communes, API officielle geo.api.gouv.fr), qui sert à estimer la lumière des villes la nuit.

À relancer une ou deux fois par an (quelques secondes) :  python3 outils/evenements.py
"""
import json, pathlib, sys, time, urllib.error, urllib.parse, urllib.request
ICI = pathlib.Path(__file__).resolve().parent.parent / 'donnees'
SORTES = {'Q178561': 'Bataille', 'Q188055': 'Siège', 'Q1261499': 'Bataille navale', 'Q18493502': '', 'Q3199915': 'Massacre', 'Q124757': 'Émeute', 'Q8065': 'Catastrophe naturelle', 'Q744913': 'Accident d’avion', 'Q1078765': 'Accident de train', 'Q131569': 'Traité', 'Q891854': 'Attentat', 'Q168983': 'Incendie', 'Q8068': 'Inondation', 'Q7944': 'Séisme', 'Q645883': 'Opération militaire', 'Q3839081': 'Catastrophe', 'Q650711': 'Combat', 'Q9687': 'Accident', 'Q2620513': 'Naufrage'}

def lire(url, essais=6):
    for i in range(essais):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'liste-evenements/1.0', 'Accept': 'application/json, application/sparql-results+json'}), timeout=120))
        except urllib.error.URLError as e:
            if i == essais - 1: raise
            print('  nouvel essai bientôt :', e, file=sys.stderr); time.sleep(70 * (i + 1))  # Wikidata accepte parfois une seule lecture par minute

def evenements():
    q = '''SELECT ?e ?nom ?la ?lo ?d ?t ?art WHERE { VALUES ?t { %s } ?e wdt:P31 ?t; wdt:P17 wd:Q142; p:P625/psv:P625 [ wikibase:geoLatitude ?la; wikibase:geoLongitude ?lo ].
      OPTIONAL { ?e wdt:P585 ?d1 } OPTIONAL { ?e wdt:P580 ?d2 } BIND(COALESCE(?d1, ?d2) AS ?d) FILTER(BOUND(?d))
      ?art schema:about ?e; schema:isPartOf <https://fr.wikipedia.org/>; schema:name ?nom }''' % ' '.join('wd:' + s for s in SORTES)
    R = {}
    for b in lire('https://query.wikidata.org/sparql?format=json&query=' + urllib.parse.quote(q))['results']['bindings']:
        v = {k: x['value'] for k, x in b.items()}; la, lo, d = float(v['la']), float(v['lo']), v['d']
        if d.startswith('-') or not ((41 < la < 51.3 and -5.5 < lo < 9.8) or (-22 < la < 19 and (-62.5 < lo < -51 or 44 < lo < 56))): continue
        annee, jour = int(d[:4]), d[:10]  # avant 1800, le calendrier et la précision varient : seule l'année est gardée
        R.setdefault(v['e'], [v['nom'], jour if annee >= 1800 and not jour.endswith('-01-01') else str(annee), round(la, 4), round(lo, 4), urllib.parse.unquote(v['art'].rsplit('/', 1)[-1]), SORTES[v['t'].rsplit('/', 1)[-1]]])
    return sorted(R.values(), key=lambda x: int(x[1][:4]) if '-' in x[1] else int(x[1]))

if __name__ == '__main__':
    E = evenements(); C = [[round(c['centre']['coordinates'][1], 3), round(c['centre']['coordinates'][0], 3), c.get('population', 0)] for c in lire('https://geo.api.gouv.fr/communes?fields=centre,population&format=json') if c.get('centre')]
    print(len(E), 'événements,', len(C), 'communes')
    if len(E) < 900 or len(C) < 34000: sys.exit('Trop peu de réponses : rien n’est remplacé.')
    for nom, L in (('evenements', E), ('communes', C)): (ICI / f'{nom}.json').write_text(json.dumps(L, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
