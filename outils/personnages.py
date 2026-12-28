#!/usr/bin/env python3
"""Refait la liste des personnages connus nés dans chaque commune (donnees/personnages/<département>.json).

Source : Wikidata (licence CC0), lu par QLever, le moteur public de l'université de Fribourg : la question est trop lourde pour le service habituel.
Seules les personnes connues dans au moins dix langues sont gardées, douze par commune au plus. À relancer une fois par an (moins d'une minute) :  python3 outils/personnages.py
"""
import csv, io, json, pathlib, re, sys, time, urllib.error, urllib.parse, urllib.request
from collections import defaultdict
ICI = pathlib.Path(__file__).resolve().parent.parent / 'donnees' / 'personnages'
Q = '''PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX wd: <http://www.wikidata.org/entity/> PREFIX schema: <http://schema.org/> PREFIX wikibase: <http://wikiba.se/ontology#> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT ?p ?code ?n ?art ?nom ?ne ?mort ?quoi WHERE { ?v wdt:P374 ?code . ?p wdt:P19 ?v . ?p wdt:P31 wd:Q5 . ?p wikibase:sitelinks ?n . FILTER(?n >= 10)
  ?art schema:about ?p . ?art schema:isPartOf <https://fr.wikipedia.org/> . ?p rdfs:label ?nom . FILTER(LANG(?nom) = "fr")
  OPTIONAL { ?p wdt:P569 ?ne } OPTIONAL { ?p wdt:P570 ?mort } OPTIONAL { ?p schema:description ?quoi . FILTER(LANG(?quoi) = "fr") } }'''

def lire(essais=6):
    for i in range(essais):
        try: return urllib.request.urlopen(urllib.request.Request('https://qlever.dev/api/wikidata', data=urllib.parse.urlencode({'query': Q}).encode(), headers={'User-Agent': 'liste-personnages/1.0', 'Accept': 'text/csv'}), timeout=300).read().decode()
        except urllib.error.URLError as e:
            if i == essais - 1: raise
            print('  nouvel essai bientôt :', e, file=sys.stderr); time.sleep(90 * (i + 1))

if __name__ == '__main__':
    P = {}
    annee = lambda d: (m := re.match(r'(-?)0*(\d{1,4})-', d or '')) and int(m[1] + m[2]) or None
    for x in csv.DictReader(io.StringIO(lire())):
        if not re.fullmatch(r'\d[\dAB]\d{3}', x['code']): continue
        P.setdefault((x['code'], x['p']), [x['nom'], annee(x['ne']), annee(x['mort']), x['quoi'][:110], urllib.parse.unquote(x['art'].rsplit('/', 1)[-1]), int(x['n'])])
    C = defaultdict(list)
    for (code, _), v in P.items(): C[code].append(v)
    print(len(P), 'personnages dans', len(C), 'communes')
    if len(P) < 8000: sys.exit('Trop peu de réponses : rien n’est remplacé.')
    D = defaultdict(dict)
    for code, L in C.items(): D[code[:3] if code.startswith('97') else code[:2]][code] = [v[:5] for v in sorted(L, key=lambda v: -v[5])[:12]]
    ICI.mkdir(parents=True, exist_ok=True)
    for f in ICI.glob('*.json'): f.unlink()
    for dep, T in D.items(): (ICI / f'{dep}.json').write_text(json.dumps(dict(sorted(T.items())), ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
