#!/usr/bin/env python3
"""Refait la liste des monuments historiques livrée avec le site (donnees/monuments/).

Base Mérimée du ministère de la Culture (liste officielle), complétée par Wikidata (nom usuel, photo, article Wikipédia).
À relancer une ou deux fois par an (environ 6 minutes) :  python3 outils/monuments.py
"""
import csv, io, json, math, pathlib, sys, time, urllib.parse, urllib.request
from collections import defaultdict

ICI = pathlib.Path(__file__).resolve().parent.parent / 'donnees' / 'monuments'
MERIMEE = 'https://www.data.gouv.fr/fr/datasets/r/3a52af4a-f9da-4dcc-8110-b07774dfb3bc'
WIKIDATA = 'https://query.wikidata.org/sparql'
csv.field_size_limit(10**8)

def lire(url, essais=6):
    for i in range(essais):
        try:
            d = urllib.request.Request(url, headers={'User-Agent': 'liste-monuments/1.0', 'Accept': '*/*'})
            return urllib.request.urlopen(d, timeout=120).read()
        except Exception as e:
            if i == essais - 1: raise
            print('  nouvel essai :', e, file=sys.stderr); time.sleep(70 * (i + 1))  # Wikidata refuse parfois plusieurs minutes de suite

def wikidata():
    fiches = {}
    for suffixe in range(0, 10, 2):  # par dernier chiffre de la référence ; Wikidata demande au plus une lecture par minute
        if suffixe: time.sleep(65)
        q = f'''SELECT ?ref ?c ?img ?art ?nom WHERE {{ ?g wdt:P380 ?ref. FILTER(STRENDS(?ref, "{suffixe}") || STRENDS(?ref, "{suffixe + 1}"))
          OPTIONAL {{ ?g wdt:P625 ?c }} OPTIONAL {{ ?g wdt:P18 ?img }} OPTIONAL {{ ?g rdfs:label ?nom. FILTER(LANG(?nom) = "fr") }}
          OPTIONAL {{ ?art schema:about ?g; schema:isPartOf <https://fr.wikipedia.org/> }} }}'''
        r = json.loads(lire(WIKIDATA + '?format=json&query=' + urllib.parse.quote(q)))['results']['bindings']
        print(f'  Wikidata {suffixe // 2 + 1}/5 : {len(r)} lignes')
        for b in r:
            v = lambda k: b[k]['value'] if k in b else ''
            fin = lambda k: urllib.parse.unquote(v(k).rsplit('/', 1)[-1])
            f = fiches.setdefault(v('ref'), {'nom': '', 'photo': '', 'article': '', 'c': None})
            f['nom'] = f['nom'] or v('nom'); f['photo'] = f['photo'] or fin('img'); f['article'] = f['article'] or fin('art')
            if not f['c'] and v('c').startswith('Point('):
                lo, la = map(float, v('c')[6:-1].split()); f['c'] = (la, lo)
    return fiches

def principal():
    texte = lire(MERIMEE).decode('utf-8-sig')
    L = list(csv.DictReader(io.StringIO(texte), delimiter='|' if texte[:3000].count('|') > 20 else ';' if texte[:3000].count(';') > 20 else ','))
    print('Mérimée :', len(L), 'notices')
    W, cases, sans, total = wikidata(), defaultdict(list), 0, 0
    for n in L:
        ref = n['Reference']; w = W.get(ref, {})
        try: la, lo = map(float, n['coordonnees_au_format_WGS84'].split(','))
        except ValueError:
            if not w.get('c'): sans += 1; continue
            la, lo = w['c']
        nom = w.get('nom') or n['Titre_editorial_de_la_notice'] or n['Denomination_de_l_edifice']
        cases[f'{math.floor(la)}_{math.floor(lo)}'].append([ref, nom, round(la, 5), round(lo, 5), w.get('photo', ''), w.get('article', ''), n['Denomination_de_l_edifice'].split(';')[0].strip()])
        total += 1
    if total < 40000: sys.exit(f'Seulement {total} monuments : quelque chose a changé à la source, rien n’est remplacé.')
    ICI.mkdir(parents=True, exist_ok=True)
    for f in ICI.glob('*.json'): f.unlink()
    for k, v in cases.items(): (ICI / f'{k}.json').write_text(json.dumps(sorted(v), ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    (ICI / 'index.json').write_text(json.dumps({'date': time.strftime('%Y-%m-%d'), 'cases': sorted(cases)}), encoding='utf-8')
    photos = sum(1 for v in cases.values() for x in v if x[4])
    print(f'{total} monuments en {len(cases)} carrés, {photos} avec photo, {sans} sans position (écartés)')

principal()
