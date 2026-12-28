#!/usr/bin/env python3
"""Refait les points pratiques livrés avec le site (donnees/points/) : eau potable, toilettes, commerces, santé, cascades, lavoirs…

Source : OpenStreetMap (licence ODbL), extraits régionaux d'OpenStreetMap France. Un fichier par carré d'un degré, comme les monuments.
À relancer quelques fois par an (environ 20 minutes, demande « pip install osmium ») :  python3 outils/points.py
"""
import json, math, os, pathlib, re, sys, tempfile, time, urllib.request
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
import osmium

ICI = pathlib.Path(__file__).resolve().parent.parent / 'donnees' / 'points'
BASE = 'https://download.openstreetmap.fr/extracts/'
CLES = ['amenity', 'shop', 'tourism', 'leisure', 'waterway', 'man_made', 'historic', 'natural']
TYPES = {
    ('amenity', 'drinking_water'): 'eau', ('amenity', 'toilets'): 'toilettes', ('tourism', 'picnic_site'): 'pique', ('leisure', 'picnic_table'): 'pique', ('tourism', 'viewpoint'): 'vue',
    ('waterway', 'waterfall'): 'cascade', ('man_made', 'windmill'): 'moulin', ('man_made', 'watermill'): 'moulin', ('historic', 'lavoir'): 'lavoir', ('amenity', 'lavoir'): 'lavoir', ('historic', 'wash_house'): 'lavoir',
    ('amenity', 'pharmacy'): 'pharmacie', ('amenity', 'hospital'): 'hopital', ('amenity', 'post_office'): 'poste', ('amenity', 'bank'): 'banque', ('amenity', 'atm'): 'billets',
    ('amenity', 'marketplace'): 'marche', ('amenity', 'library'): 'bibliotheque', ('amenity', 'cinema'): 'cinema', ('shop', 'bakery'): 'boulangerie', ('shop', 'supermarket'): 'supermarche',
    ('tourism', 'museum'): 'musee', ('tourism', 'zoo'): 'zoo', ('tourism', 'aquarium'): 'zoo', ('tourism', 'theme_park'): 'parc', ('leisure', 'water_park'): 'parc', ('leisure', 'playground'): 'jeux',
    ('leisure', 'swimming_area'): 'baignade', ('leisure', 'beach_resort'): 'baignade', ('natural', 'beach'): 'baignade',
    ('shop', 'convenience'): 'superette', ('shop', 'farm'): 'ferme', ('amenity', 'charging_station'): 'borne', ('amenity', 'parking'): 'parking',
}
def lire(url): return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'liste-points/1.0'}), timeout=180)
def insister(f, essais=5): # le serveur coupe parfois : on attend, puis on recommence
    for i in range(essais):
        try: return f()
        except OSError:
            if i == essais - 1: raise
            time.sleep(10 * (i + 1))
def telecharger(url, nom):
    with lire(url) as r, open(nom, 'wb') as f:
        while bloc := r.read(1 << 20): f.write(bloc)
        attendu = int(r.headers.get('Content-Length') or 0)
    if attendu and os.path.getsize(nom) != attendu: raise OSError('téléchargement incomplet')

PRECIS = {'musee', 'zoo', 'parc', 'baignade', 'horaires'}  # pour ceux-là, on garde aussi les horaires, la gratuité et l'accès
def details(t):  # h : horaires (écriture d'OpenStreetMap), g : gratuit 1 ou payant 0, r : accessible en fauteuil (donc en poussette), c : chiens acceptés
    d = {}
    if t.get('opening_hours'): d['h'] = t.get('opening_hours')[:160]
    if t.get('fee') in ('yes', 'no'): d['g'] = int(t.get('fee') == 'no')
    if t.get('wheelchair') in ('yes', 'no'): d['r'] = int(t.get('wheelchair') == 'yes')
    if t.get('dog') in ('yes', 'leashed', 'no'): d['c'] = int(t.get('dog') != 'no')
    return d
def sorte(t):
    if t.get('access') in ('private', 'no'): return None
    if t.get('natural') == 'tree': return 'arbre' if t.get('denotation') == 'natural_monument' else None
    for k in CLES:
        s = TYPES.get((k, t.get(k)))
        if s == 'parking' and (not t.get('name') or t.get('access') in ('customers', 'permit')): continue
        if s == 'moulin' and re.match(r'(borne|puisage)\b', t.get('name') or '', re.I): continue  # bornes d'irrigation mal rangées
        if s == 'baignade' and k == 'natural' and not t.get('name'): continue
        if s: return s
    if t.get('historic') == 'memorial' and (t.get('memorial') == 'war_memorial' or re.match(r'monument aux morts', t.get('name') or '', re.I)): return 'morts'
    if t.get('historic') and t.get('opening_hours'): return 'horaires'  # châteaux, abbayes, sites : seuls leurs horaires servent

def region(url):
    fichier = tempfile.NamedTemporaryFile(suffix='.osm.pbf', delete=False)
    try:
        fichier.close(); insister(lambda: telecharger(url, fichier.name)); R = []
        for o in osmium.FileProcessor(fichier.name, osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(osmium.filter.KeyFilter(*CLES)):
            t = o.tags; s = sorte(t)
            if not s: continue
            if o.is_node(): la, lo, i = o.lat, o.lon, 'n%d' % o.id
            else:
                P = [(n.lat, n.lon) for n in o.nodes if n.location.valid()]
                if not P: continue
                la, lo, i = sum(p[0] for p in P) / len(P), sum(p[1] for p in P) / len(P), 'w%d' % o.id
            R.append((i, s, round(la, 5), round(lo, 5), (t.get('name') or t.get('brand') or '')[:80], details(t) if s in PRECIS else {}))
        print(url.rsplit('/', 1)[1], len(R), flush=True); return R
    finally: os.unlink(fichier.name)

def liste():
    # Un fichier par département quand il existe, sinon la région entière : rien n'est lu deux fois.
    voir = lambda d: re.findall(r'href="([a-z0-9_\-]+(?:/|-latest\.osm\.pbf))"', insister(lambda: lire(BASE + d).read()).decode())
    U = []
    F = voir('europe/france/'); dossiers = {f[:-1] for f in F if f.endswith('/')}
    for f in F:
        if f.endswith('.pbf') and f[:-15] not in dossiers: U.append(f'{BASE}europe/france/{f}')
    for d in dossiers: U += [f'{BASE}europe/france/{d}/{f}' for f in voir(f'europe/france/{d}/') if f.endswith('.pbf')]
    return sorted(U) + [f'{BASE}{x}-latest.osm.pbf' for x in ('central-america/guadeloupe', 'central-america/martinique', 'south-america/guyane', 'africa/reunion', 'africa/mayotte')]

if __name__ == '__main__':
    U = liste(); print(len(U), 'extraits')
    if '--liste' in sys.argv: print('\n'.join(U)); sys.exit()
    C, vus, N = defaultdict(lambda: defaultdict(list)), set(), defaultdict(int)
    with ProcessPoolExecutor(int(os.environ.get('NB', 4))) as ex:
        for R in ex.map(region, U):
            for i, s, la, lo, nom, d in R:
                if i in vus: continue
                vus.add(i); N[s] += 1; C[f'{math.floor(la)}_{math.floor(lo)}'][s].append([la, lo, nom, d] if d else [la, lo, nom] if nom else [la, lo])
    print(dict(N)); assert N['pharmacie'] > 15000 and N['eau'] > 15000, 'liste incomplète : rien n’est remplacé'
    ICI.mkdir(parents=True, exist_ok=True)
    for f in ICI.glob('*.json'): f.unlink()
    for k, T in C.items(): (ICI / f'{k}.json').write_text(json.dumps({s: sorted(L, key=lambda x: x[:2]) for s, L in sorted(T.items())}, ensure_ascii=False, separators=(',', ':')))
    (ICI / 'index.json').write_text(json.dumps({'cases': sorted(C)}, separators=(',', ':')))
    print(len(C), 'carrés')
