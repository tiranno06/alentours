import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../js/terrain.js';
import { lirePhotosRue } from '../js/calculs.js';
const grille = (n, t, f) => ({
  n,
  t,
  V: Float32Array.from({ length: n * n }, (_, k) => f(((k % n) / (n - 1) - 0.5) * t, (Math.floor(k / n) / (n - 1) - 0.5) * t)),
});
test('former : un carré plat reste plat, avec un bâtiment aux murs droits', () => {
  const g = grille(101, 0.2, (x, z) => (Math.abs(x) < 0.02 && Math.abs(z) < 0.02 ? 110 : 100)),
    b = [
      [
        [-0.02, -0.02],
        [0.02, -0.02],
        [0.02, 0.02],
        [-0.02, 0.02],
        [-0.02, -0.02],
      ],
    ];
  const r = F.former({ V: g.V, n: 101, x: 0, z: 0, t: 0.2, base: 100, parent: null, bati: [b] }),
    c = 50 * 101 + 50;
  assert.ok(Math.abs(r.H[c] - 0.01) < 1e-6);
  assert.ok(Math.abs(r.H[0]) < 1e-6);
  assert.ok(r.mur.some(m => m === 3));
  assert.ok(!r.P.some(Number.isNaN));
  assert.ok(Math.max(...r.I) < r.P.length / 3);
  const s = F.former({
    V: g.V.map((v, i) => (i % 7 ? v : NaN)),
    n: 101,
    x: 0,
    z: 0,
    t: 0.2,
    base: 100,
    parent: { H: r.H, n: 101, x: 0, z: 0, t: 0.2 },
    bati: [],
  });
  assert.equal(s.I, null);
  assert.ok(!s.P.some(Number.isNaN));
});
test('mesures : distance, pente, surface', () => {
  const m = F.mesures([
    [0, 0, 0],
    [0.1, 0.01, 0],
    [0.1, 0.01, 0.1],
    [0, 0, 0.1],
  ]);
  assert.ok(Math.abs(m.distance - 300) < 1e-6);
  assert.ok(Math.abs(m.surface - 10000) < 1e-6);
  assert.equal(m.denivele, 0);
  assert.equal(F.mesures([[0, 0, 0]]).distance, 0);
  assert.ok(
    Math.abs(
      F.mesures([
        [0, 0, 0],
        [0.1, 0.01, 0],
      ]).pente - 10,
    ) < 1e-9,
  );
});
test('dans un polygone, avec une cour', () => {
  const c = r => [
      [-r, -r],
      [r, -r],
      [r, r],
      [-r, r],
      [-r, -r],
    ],
    P = [c(2), c(1)];
  assert.ok(F.dansPolygone(1.5, 0, P));
  assert.ok(!F.dansPolygone(0, 0, P));
  assert.ok(!F.dansPolygone(3, 0, P));
});
test('horizon : une crête cache ce qui est derrière, pas ce qui dépasse', () => {
  const G = [
      grille(301, 40, (x, z) =>
        z < -4.8 && z > -5.3 ? 600 : Math.hypot(x, z + 10) < 0.4 ? 900 : Math.hypot(x, z + 15) < 0.2 ? 1900 : 100,
      ),
    ],
    L = [
      { nom: 'caché', x: 0, z: -10, importance: 1 },
      { nom: 'visible', x: 0, z: -15, importance: 2 },
    ];
  assert.deepEqual(
    F.sommetsVus(L, G, 102).map(s => s.nom),
    ['visible'],
  );
  assert.ok(Math.abs(F.sommetsVus(L, G, 102)[0].cap) < 0.01);
  const h = F.horizon(G, 102, 360);
  assert.ok(h.angle[0] > 5 && h.angle[180] < 1);
  assert.ok(h.loin[0] > 14);
});
test('la Terre est ronde : 150 m à 60 km passent sous l’horizon', () => {
  const G = [grille(601, 140, (x, z) => (Math.hypot(x, z + 60) < 0.5 ? 150 : 0))];
  assert.equal(F.sommetsVus([{ nom: 'a', x: 0, z: -60, importance: 1 }], G, 2).length, 0);
  assert.equal(F.sommetsVus([{ nom: 'a', x: 0, z: -60, importance: 1 }], G, 400).length, 1);
});
test('photos de rue : serveurs connus et licences libres seulement', () => {
  const f = (href, license, lo = 5.5) => ({
      assets: { sd: { href } },
      properties: { license, datetime: '2025-01-02T00:00Z', 'geovisio:producer': 'A' },
      geometry: { coordinates: [lo, 47.5] },
    }),
    u = 'https://panoramax.ign.fr/a.jpg';
  const L = lirePhotosRue(
    {
      features: [
        f(u, 'CC-BY-SA-4.0', 5.501),
        f(u, 'etalab-2.0'),
        f(u, 'etalab-2.0'),
        f('https://exemple.org/a.jpg', 'CC-BY-4.0'),
        f(u, 'proprietary'),
      ],
    },
    47.5,
    5.5,
  );
  assert.equal(L.length, 2);
  assert.equal(L[0].licence, 'Licence ouverte');
  assert.deepEqual(lirePhotosRue(null, 1, 1), []);
});
