import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/calculs.js';
import { murs } from '../js/murs.js';

test('distance Dijon - Beaune : environ 37 km', () => {
  const d = C.distance(47.322, 5.0415, 47.0241, 4.8389);
  assert.ok(d > 36000 && d < 37500, String(d));
});
test('le cadre contient le rayon demandé', () => {
  const [o, s, e, n] = C.cadre(47, 5, 10);
  assert.ok(C.distance(47, 5, 47, e) >= 9950 && C.distance(47, 5, n, 5) >= 9950 && o < 5 && s < 47);
});
test('distance en clair', () => {
  assert.equal(C.enKm(432), '430 m');
  assert.equal(C.enKm(1250), '1,3 km');
  assert.equal(C.enKm(12400), '12 km');
});
test('texte piégé neutralisé', () => assert.equal(C.esc('<img onerror="x">\''), '&lt;img onerror=&quot;x&quot;&gt;&#39;'));
test('famille devinée par le nom', () => {
  assert.equal(C.familleDuNom('château de Bussy-Rabutin'), 'chateau');
  assert.equal(C.familleDuNom('Ruines du château de Vergy'), 'ruine');
  assert.equal(C.familleDuNom('chartreuse de Champmol'), 'religieux');
  assert.equal(C.familleDuNom('Église Saint-Michel'), 'religieux');
  assert.equal(C.familleDuNom('dolmen de la Pierre'), 'pierre');
  assert.equal(C.familleDuNom('hôtel Aubriot'), 'monument');
  assert.equal(C.familleDuNom('8 place du Château'), 'monument');
});
test('monuments : lignes livrées avec le site', () => {
  const L = C.lireMonuments([
    ['PA1', 'château A', 47, 5, 'A b.jpg', 'Château_A', 'château'],
    ['PA2', 'La Motte', 47, 5, '', '', 'grotte'],
    ['PA3', 'x', null, 5],
  ]);
  assert.equal(L.length, 2);
  assert.deepEqual([L[0].id, L[0].nom, L[0].photo, L[0].article, L[0].famille], ['mh:PA1', 'Château A', 'A b.jpg', 'Château_A', 'chateau']);
  assert.equal(L[1].famille, 'grotte');
  assert.deepEqual(C.lireMonuments(null), []);
});
test('carrés touchés, y compris à l’ouest de Greenwich', () => {
  assert.deepEqual(C.carres(47.5, 5.5, 10), ['47_5']);
  assert.deepEqual(C.carres(48.02, -0.02, 10), ['47_-1', '47_0', '48_-1', '48_0']);
});
test('lieux de l’IGN : famille et milieu', () => {
  const f = (nature, detail, g) => ({
    geometry: g,
    properties: { cleabs: 'X' + nature, nature, nature_detaillee: detail, toponyme: 'Lieu', commune: 'TALANT' },
  });
  const L = C.lireIgn({
    features: [
      f('Point de vue', null, {
        type: 'Polygon',
        coordinates: [
          [
            [5, 47],
            [5.2, 47.2],
          ],
        ],
      }),
      f('Mairie', null, { type: 'Point', coordinates: [5, 47] }),
      f('Grotte', null, null),
    ],
  });
  assert.equal(L.length, 1);
  assert.equal(L[0].famille, 'vue');
  assert.ok(Math.abs(L[0].la - 47.1) < 1e-9 && Math.abs(L[0].lo - 5.1) < 1e-9);
});
test('un même château donné par deux sources n’apparaît qu’une fois, avec sa photo', () => {
  const a = { id: 'mh:1', nom: 'Château de Talmay', famille: 'chateau', la: 47, lo: 5, photo: 'x.jpg', source: 'M' },
    b = { id: 'ign:1', nom: 'Château de Talmay', famille: 'chateau', la: 47.0005, lo: 5, source: 'IGN' };
  const c = { id: 'ign:2', nom: 'Grotte', famille: 'grotte', la: 47.0005, lo: 5, source: 'IGN' },
    loin = { id: 'ign:3', nom: 'Loin', famille: 'vue', la: 48, lo: 5, source: 'IGN' };
  const L = C.fusionner([b, a, c, loin], 47, 5, 10);
  assert.deepEqual(
    L.map(x => x.id),
    ['mh:1', 'ign:2'],
  );
  assert.equal(L[0].photo, 'x.jpg');
});
// météo : heures de Paris, 9 h à 18 h
const serie = f => {
  const T = [];
  for (let h = 0; h < 72; h++) {
    const d = new Date(Date.UTC(2026, 11, 27, h));
    T.push({
      time: d.toISOString(),
      data: {
        instant: { details: { air_temperature: 10, wind_speed: 2, cloud_area_fraction: 20 } },
        next_1_hours: { details: { precipitation_amount: f(d) } },
      },
    });
  }
  return { properties: { timeseries: T } };
};
test('météo : la pluie de la nuit ne compte pas, le jour sec gagne', () => {
  const J = C.joursMeteo(
    serie(d => (d.getUTCDate() === 27 && d.getUTCHours() === 12 ? 6 : d.getUTCHours() === 2 ? 9 : 0)),
    new Date('2026-12-27T05:00:00Z'),
  );
  assert.equal(J[0].jour, '2026-12-27');
  assert.equal(J[0].pluie, 6);
  assert.equal(J[1].pluie, 0);
  assert.equal(C.meilleurJour(J).jour, '2026-12-28');
});
test('météo : une journée presque finie n’est plus proposée', () => {
  assert.equal(
    C.joursMeteo(
      serie(() => 0),
      new Date('2026-12-27T16:30:00Z'),
    )[0].jour,
    '2026-12-28',
  );
});
test('météo : réponse vide', () => {
  assert.deepEqual(C.joursMeteo({}, new Date()), []);
  assert.equal(C.meilleurJour([]), null);
});
test('pas de beau jour : le dire', () =>
  assert.equal(
    C.meilleurJour(
      C.joursMeteo(
        serie(() => 3),
        new Date('2026-12-27T05:00:00Z'),
      ),
    ).beau,
    false,
  ));
test('idée de sortie : jamais un lieu visité, les mieux documentés d’abord', () => {
  const L = [
    { id: 'a', nom: 'A', distance: 1 },
    { id: 'b', nom: 'B', distance: 9000, photo: 'x', article: 'y' },
    { id: 'c', nom: 'C', distance: 5000, photo: 'x', article: 'y' },
    { id: 'd', nom: '', distance: 1 },
  ];
  assert.deepEqual(
    C.idees(L, { c: { statut: 'visite' } }).map(x => x.id),
    ['b', 'a'],
  );
  assert.equal(C.idees(L, { a: { statut: 'avoir' } })[0].id, 'a');
});
test('sauvegarde : fichier étranger refusé, entrées abîmées ignorées', () => {
  assert.throws(() => C.verifierSauvegarde({ x: 1 }));
  assert.throws(() => C.verifierSauvegarde(null));
  const L = C.verifierSauvegarde({
    site: 'alentours',
    carnet: [
      { id: 'a', nom: 'A', la: 47, lo: 5, statut: 'visite', photos: ['data:image/jpeg;base64,AA', 'javascript:1'] },
      { id: 3 },
      null,
    ],
  });
  assert.equal(L.length, 1);
  assert.deepEqual(L[0].photos, ['data:image/jpeg;base64,AA']);
});

test('eau : une ligne par contrôle, dernières mesures, contrôles hors limites', () => {
  const l = (code, date, p, v, b = 'C') => ({
    code_prelevement: code,
    date_prelevement: date + 'T08:00:00Z',
    code_parametre: p,
    resultat_numerique: v,
    resultat_alphanumerique: String(v),
    libelle_unite: 'mg/L',
    conformite_limites_bact_prelevement: b,
    conformite_limites_pc_prelevement: 'C',
  });
  const E = C.lireEau([
    l('a', '2026-05-01', '1449', 0),
    l('a', '2026-05-01', '1340', 12),
    l('b', '2026-06-01', '1340', 9),
    l('c', '2026-01-01', '1449', 3, 'N'),
  ]);
  assert.equal(E.controles, 3);
  assert.equal(E.mauvais, 1);
  assert.equal(E.bacteries, 1);
  assert.equal(E.chimie, 0);
  assert.equal(E.nitrates.valeur, 9);
  assert.equal(E.dernier.date, '2026-06-01');
  assert.equal(E.dernierMauvais, '2026-01-01');
  assert.equal(C.lireEau([]).controles, 0);
});
test('ventes : une case vide n’est pas un prix de zéro', () => {
  const v = C.lireVentes({
    code_geo: '11069',
    libelle_geo: 'X',
    nb_ventes_whole_maison: 5,
    med_prix_m2_whole_maison: 1600,
    nb_ventes_whole_appartement: null,
  });
  assert.deepEqual(v.maison, { ventes: 5, prix: 1600 });
  assert.equal(v.appartement, null);
  assert.equal(C.lireVentes(undefined), null);
});
test('comptes : codes de la métropole, de la Corse et d’outre-mer', () => {
  assert.deepEqual(['11069', '2A004', '97411', '97209'].map(C.codeComptes), [
    ['011', '069'],
    ['02A', '004'],
    ['104', '411'],
    ['103', '209'],
  ]);
});
test('comptes : le fichier le plus récent est choisi, une case vide reste vide', () => {
  const b = 'comptes-individuels-des-communes-fichier-global-';
  assert.equal(C.dernierJeu([b + '2022', b + '2023-2024', b + '20090', b + '2025', 'comptes-individuels-des-collectivites']), b + '2025');
  assert.equal(C.dernierJeu([]), null);
  const K = C.lireComptes({ an: '2025', nomsst1: 'communes de plus de 100 000 hab', fprod: 10, mprod: null, fdette: null, tfb: 0 });
  assert.equal(K.lignes.length, 1);
  assert.equal(K.lignes[0].moyenne, null);
  assert.equal(K.taxe, 0);
  assert.match(K.taille, /100\u00a0000 habitants/);
});

test('recherche : la commune du nom cherché passe avant un sommet', () => {
  const f = (properties, lo, la) => ({ properties, geometry: { coordinates: [lo, la] } });
  const L = C.classerEndroits(
    [
      [f({ label: 'Mont Saint Michel 73190 Challes', type: 'locality', score: 0.95 }, 6, 45.5)],
      [f({ label: 'Le Mont-Saint-Michel', type: 'municipality', citycode: '50353', score: 0.65 }, -1.51, 48.61)],
      [
        f({ toponym: 'Mont Saint-Michel', category: ['sommet'], city: ['Curienne'], score: 0.88 }, 6, 45.6),
        f({ toponym: 'Le Mont-Saint-Michel', category: ['lieu-dit habité'], citycode: ['50353'], score: 0.8 }, -1.511, 48.636),
      ],
    ],
    'mont saint michel',
  );
  assert.equal(L[0].nom, 'Le Mont-Saint-Michel');
  assert.equal(L[0].code, '50353');
  assert.equal(
    C.classerEndroits(
      [
        [f({ label: 'Rue de la Tour Eiffel 59390 Lys', type: 'street', score: 0.69 }, 3, 50)],
        [],
        [f({ toponym: 'Tour Eiffel', category: ['monument'], city: ['Paris'], score: 0.91 }, 2.29, 48.85)],
      ],
      'tour eiffel',
    )[0].detail,
    'monument, Paris',
  );
  assert.deepEqual(C.classerEndroits([[], [], []], 'xyz'), []);
});

test("murs droits : le toit reste plat jusqu'au bord et la rue reste basse", () => {
  const n = 41,
    t = 0.02,
    H = new Float32Array(n * n); // carré de 20 m, un point tous les 50 cm, bâtiment de 10 m de côté et 10 m de haut, bords flous
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const d = Math.max(Math.abs(i - 20), Math.abs(j - 20)) * 0.5;
      H[j * n + i] = 0.01 * Math.max(0, Math.min(1, (6 - d) / 2));
    }
  const c = 0.00501,
    M = murs(
      [
        [
          [
            [-c, -c],
            [c, -c],
            [c, c],
            [-c, c],
            [-c, -c],
          ],
        ],
      ],
      H,
      new Float32Array(n * n),
      n,
      0,
      0,
      t,
    );
  assert.ok(M.nb > 0);
  assert.ok(H[20 * n + 30] > 0.0095, 'bord du toit');
  assert.ok(H[20 * n + 33] < 0.0005, 'pied du mur');
  assert.ok(M.I.every(i => i < n * n + M.nb));
  for (let k = 0; k < M.nb; k++)
    if (M.mur[k] > 1) assert.ok(M.P[k * 3] * M.NO[k * 3] + M.P[k * 3 + 2] * M.NO[k * 3 + 2] > 0, 'tourné vers la rue');
});
