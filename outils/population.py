#!/usr/bin/env python3
"""Refait la population de chaque commune depuis 1876, livrée avec le site (donnees/population/<département>.json).

Source : Insee, recensements de 1876 à aujourd'hui, limites actuelles des communes. Une nouvelle année paraît fin décembre.
À relancer une fois par an (moins d'une minute, demande « pip install openpyxl ») :  python3 outils/population.py
"""
import io, json, pathlib, re, urllib.request
from collections import defaultdict
import openpyxl

ICI = pathlib.Path(__file__).resolve().parent.parent / 'donnees' / 'population'
PAGE = 'https://www.insee.fr/fr/statistiques/3698339'
def lire(url): return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (liste-population/1.0)'}), timeout=120).read()

fichier = re.search(r'/fr/statistiques/fichier/3698339/base-pop-historiques[^"]*\.xlsx', lire(PAGE).decode('utf8', 'replace')).group(0)
feuille = openpyxl.load_workbook(io.BytesIO(lire('https://www.insee.fr' + fichier)), read_only=True).worksheets[0]
feuille.reset_dimensions()
colonnes, D = None, defaultdict(dict)
for ligne in feuille.iter_rows(values_only=True):
    if ligne and ligne[0] == 'CODGEO':
        colonnes = sorted((int(re.search(r'\d{4}$', c).group()), i) for i, c in enumerate(ligne) if re.match(r'P\w+\d{4}$', str(c)))
        recentes = [a for a, _ in colonnes if a >= 2006]; garder = {a for a in recentes if (recentes[-1] - a) % 5 == 0}  # depuis 2006 : une année sur cinq suffit
        colonnes = [(a, i) for a, i in colonnes if a < 2006 or a in garder]
    elif colonnes and ligne and ligne[0]:
        code = str(ligne[0]); D[code[:3] if code.startswith('97') else code[:2]][code] = [int(ligne[i]) if str(ligne[i] if ligne[i] is not None else '').strip().isdigit() else None for _, i in colonnes]
n = sum(map(len, D.values()))
assert n > 34000 and len(D) >= 100, f'liste incomplète : {n} communes, {len(D)} départements'
ICI.mkdir(parents=True, exist_ok=True)
for dep, C in D.items():
    (ICI / f'{dep}.json').write_text(json.dumps({'annees': [a for a, _ in colonnes], 'communes': C}, separators=(',', ':')))
print(n, 'communes,', len(D), 'départements, années', [a for a, _ in colonnes])
