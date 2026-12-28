// Vérifie que chaque source du site répond encore, et que sa réponse se lit toujours. Lancé chaque semaine par .github/workflows/sources.yml.
//   node outils/controle.mjs
import * as S from '../js/sources.js';
import * as So from '../js/sorties.js';
import * as C from '../js/calculs.js';
const la = 43.2066,
  lo = 2.364,
  ville = { la: 43.213, lo: 2.351 },
  hier = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10),
  jour = n => hier(-n),
  code = '11069',
  maintenant = new Date(),
  plein = j => j?.features?.length > 0;
const ESSAIS = [
  [
    'Recherche d’adresses (IGN)',
    S.chercherEndroit('Carcassonne'),
    (...J) =>
      C.classerEndroits(
        J.map(j => j.features),
        'Carcassonne',
      )[0]?.nom === 'Carcassonne',
  ],
  ['Lieux de l’IGN', S.ign(la, lo, 5), (...J) => J.some(j => C.lireIgn(j).length)],
  [
    'Commune (geo.api.gouv.fr)',
    [S.contour(la, lo), S.commune(la, lo), S.departement(la, lo)],
    (a, b, c) => a[0].contour && b[0].population && c[0].codeDepartement === '11',
  ],
  ['Météo (MET Norway)', [S.meteo(la, lo)], j => C.joursMeteo(j, maintenant).length > 2],
  ['Images de l’IGN', S.EPOQUES.map(e => S.carre(e[1], la, lo, 4, 256, e[2])), null, 'image'],
  ['Altitudes de l’IGN', [S.TERRAIN, S.SURFACE, S.LASER].map(c => S.carre(c, la, lo, 1, 64, S.ALTITUDES)), null, 'altitudes'],
  [
    'Bâtiments, eau et sommets (IGN)',
    [S.batiments(la, lo, 0.5), S.surfacesEau(la, lo, 3), S.sommets(45.9, 6.13, 15), S.agesBatiments(la, lo, 0.5)],
    (...J) => J.every(plein),
  ],
  [
    'Itinéraires et altitudes de parcours (IGN)',
    [
      S.trajet([{ la, lo }, ville], 'pedestrian'),
      S.trajet([{ la, lo }, ville], 'car'),
      S.altitudesDe([
        [lo, la],
        [2.351, 43.213],
      ]),
    ],
    (a, b, c) => a.geometry.coordinates.length > 5 && b.distance > 500 && c.elevations.length === 2,
  ],
  ['Occupation des sols', [90, 18].map(a => S.imageSol(a, [260000, 5340000, 270000, 5350000], 200, 200)), null, 'image'],
  ['Eau du robinet (Hub’Eau)', [S.eau(code, hier(400))], j => j.data.length],
  ['Ventes de maisons', [S.ventes(code)], j => j.data.length],
  ['Comptes de la commune', [S.listeComptes], j => j.results.length],
  ['Maire et élections', [S.maire(code), S.municipales(code, 1)], (a, b) => a.data.length && C.lireElection(b.data[0]).listes.length],
  ['Écoles', [S.ecoles(code)], j => j.results.length > 5],
  ['Carburants', [S.carburants(la, lo)], j => C.lireCarburants(j, la, lo, 'gazole', Date.now()).length],
  ['Air et pollens', [S.air(la, lo)], j => C.lireAir(j, maintenant)],
  ['Rivières', [S.rivieres(la, lo)], j => j.data.length],
  ['Cadastre et nature protégée', [S.parcelle(la, lo)], j => plein(j)],
  ['Marées et neige', [S.mer(48.65, -2.03), S.neige(45.92, 6.87)], (a, b) => a.hourly && b],
  ['Station spatiale', [S.station], j => j.line1 && j.line2],
  ['Aurores boréales (NOAA)', [S.aurores], j => C.lireAurores(j, maintenant)],
  ['Séismes', [S.seismes(la, lo, hier(365))], j => plein(j)],
  ['Espèces (iNaturalist)', [S.especes(la, lo, maintenant.getMonth() + 1)], j => C.lireEspeces(j).length],
  ['Météo d’autrefois', [S.meteoPassee(la, lo, '1990-07-14')], j => C.tempsPasse(j)],
  [
    'Risques officiels (Géorisques)',
    [S.risques(code), S.zoneSismique(code), S.radon(code), S.arretes(code), S.argile(la, lo)],
    (liste, seisme, radon, arretes, argile) => So.lireRisques({ liste, seisme, radon, arretes, argile }).risques.length > 2,
  ],
  [
    'Sorties (OpenAgenda)',
    [S.evenementsPublics(48.85, 2.35, 15, jour(0), jour(6))],
    j => So.lireSorties(j, 48.85, 2.35, jour(0), jour(6), maintenant).length,
  ],
  ['Gares (SNCF)', [S.gares(la, lo, 40)], j => j.results[0]?.position_geographique.lat],
  [
    'Randonnées balisées et temps de trajet (IGN)',
    [S.randos(45.8995, 6.1287, 5), S.isochrone(la, lo, 30, 'car')],
    (a, b) => So.lireRandos(a).length && b.geometry,
  ],
  ['Photos de rue (Panoramax)', [S.photosRue(43.2163, 2.355, 500)], j => C.lirePhotosRue(j, 43.2163, 2.355).length],
];
const lire = async (u, sorte) => {
  const r = await fetch(u, { signal: AbortSignal.timeout(40000), headers: { 'User-Agent': 'controle-sources/1.0' } });
  if (!r.ok) throw new Error('réponse ' + r.status);
  if (!sorte) return r.json();
  const t = await r.arrayBuffer();
  if (sorte === 'image' ? !/^image/.test(r.headers.get('content-type')) || t.byteLength < 200 : t.byteLength !== 64 * 64 * 4)
    throw new Error('contenu inattendu');
  return t;
};
async function essayer([nom, U, juge, sorte], fois) {
  for (let i = 1; ; i++)
    try {
      const J = [];
      for (const u of U) J.push(await lire(u, sorte));
      if (juge && !juge(...J)) throw new Error('réponse vide ou illisible');
      console.log('✔', nom);
      return null;
    } catch (e) {
      if (i >= fois) {
        console.log('✘', nom, ':', e.message);
        return nom;
      }
      await new Promise(r => setTimeout(r, i * 60000));
    }
}
const fois = +process.argv[2] || 4,
  file = [...ESSAIS],
  rates = [];
await Promise.all(
  [1, 2, 3, 4].map(async () => {
    while (file.length) {
      const r = await essayer(file.shift(), fois);
      if (r) rates.push(r);
    }
  }),
);
if (rates.length) {
  console.log(`::error::Sources à regarder : ${rates.join(', ')}`);
  process.exit(1);
}
console.log('Toutes les sources répondent.');
