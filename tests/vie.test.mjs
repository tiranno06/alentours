import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/calculs.js';
const Q = new Date('2026-12-27T14:00Z');
test('points pratiques : les plus proches, sans dépasser le rayon', () => {
  const L = C.pointsAutour(
    [
      {
        eau: [
          [47.51, 5.5],
          [47.5, 5.5, 'Fontaine'],
        ],
        pharmacie: [[47.505, 5.5, 'P']],
        inconnu: [[47.5, 5.5]],
        cascade: [[48, 5.5]],
      },
    ],
    47.5,
    5.5,
    5,
  );
  assert.deepEqual(
    L.map(p => p.sorte),
    ['eau', 'pharmacie', 'eau'],
  );
  const S = C.lireServices(L).find(s => s.sorte === 'eau');
  assert.equal(S.n, 2);
  assert.equal(S.proche, 'Fontaine');
});
test('carburants : ni prix vieux, ni prix absent', () => {
  const s = (p, m) => ({ gazole_prix: p, gazole_maj: m, adresse: 'A', geom: { lat: 47.5, lon: 5.5 } }),
    L = C.lireCarburants(
      { results: [s(1.9, '2026-12-26T00:00Z'), s(1.2, '2025-01-01T00:00Z'), s(null, null), s(1.8, '2026-12-20T00:00Z')] },
      47.5,
      5.5,
      'gazole',
      +Q,
    );
  assert.deepEqual(
    L.map(x => x.prix),
    [1.8, 1.9],
  );
  assert.deepEqual(C.lireCarburants(null, 1, 1, 'gazole', 0), []);
});
test('sécheresse : l’eau du robinet passe avant les rivières', () => {
  const z = (type, niveauGravite) => ({
    type,
    niveauGravite,
    usages: [{ nom: 'Arrosage des jardins potagers', description: 'Interdit', concerneParticulier: true }],
  });
  assert.equal(C.lireSecheresse([z('SUP', 'crise'), z('AEP', 'alerte')]).niveau, 'alerte');
  assert.equal(C.lireSecheresse([]), null);
  assert.equal(C.lireSecheresse([z('SUP', 'crise')]).regles[0].nom, 'Arroser le potager');
});
test('air', () => {
  const time = Array.from({ length: 30 }, (_, i) => new Date(+Q + i * 36e5).toISOString());
  const a = C.lireAir({ hourly: { time, european_aqi: time.map((_, i) => (i === 3 ? 45 : 10)), grass_pollen: time.map(() => 60) } }, Q);
  assert.equal(a.mot, 'moyen');
  assert.equal(a.pollens[0].niveau, 2);
  assert.equal(C.lireAir({}, Q), null);
});
test('rivières : évolution depuis un jour', () => {
  const o = (h, v, g = 'H') => ({ code_station: 'A', grandeur_hydro: g, date_obs: new Date(+Q - h * 36e5).toISOString(), resultat_obs: v });
  const [r] = C.lireNiveaux(
    { data: [{ code_station: 'A', libelle_station: 'Aude', latitude_station: 47, longitude_station: 5 }, { code_station: 'B' }] },
    { data: [o(0, 1500), o(24, 1200), o(1, 2500, 'Q')] },
    47,
    5,
  );
  assert.equal(r.hauteur, 1.5);
  assert.equal(r.ecart.toFixed(1), '0.3');
  assert.equal(r.debit, 2.5);
});
test('élections : listes triées', () => {
  const e = C.lireElection({
    Inscrits: 100,
    Votants: 60,
    Exprimés: 50,
    'Libellé de liste 1': 'A',
    'Voix 1': 20,
    'Libellé de liste 2': 'B',
    'Voix 2': 30,
    'Voix 3': null,
  });
  assert.deepEqual(
    e.listes.map(l => l.nom),
    ['B', 'A'],
  );
  assert.equal(C.lireElection(undefined), null);
});
test('marées : maximum entre deux heures', () => {
  const t0 = Math.floor(+Q / 1000),
    time = Array.from({ length: 30 }, (_, i) => t0 + i * 3600),
    z = time.map((_, i) => 4 * Math.cos(((i - 6.3) / 12.42) * 2 * Math.PI));
  const m = C.marees({ latitude: 48, longitude: -2, hourly: { time, sea_level_height_msl: z } }, 48, -2, Q);
  assert.ok(m.marees[0].haute === false || m.marees[0].haute);
  const h = m.marees.find(x => x.haute);
  assert.ok(Math.abs((h.quand - Q) / 36e5 - 6.3) < 0.1);
  assert.equal(C.marees({ latitude: 48, longitude: -2, hourly: { time, sea_level_height_msl: z } }, 47, -2, Q), null);
  assert.equal(C.marees({ hourly: { sea_level_height_msl: [null] } }, 47, -2, Q), null);
});
