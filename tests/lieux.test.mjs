import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/calculs.js';
test('événements : proches, dans l’ordre du temps', () => {
  const L = C.evenementsAutour(
    [
      ['b', '1944-06-06', 47.5, 5.5, 'B', 'Bataille'],
      ['a', '1209', 47.51, 5.5, 'A', 'Siège'],
      ['loin', '1800', 40, 5, 'C', ''],
    ],
    47.5,
    5.5,
    10,
  );
  assert.deepEqual(
    L.map(x => [x.nom, x.annee]),
    [
      ['A', 1209],
      ['B', 1944],
    ],
  );
});
test('occupation du sol : couleurs officielles, hors commune ignoré', () => {
  const P = [230, 0, 77, 255, 128, 255, 0, 255, 127, 255, 0, 255, 255, 255, 168, 255, 0, 0, 0, 0],
    N = C.occupation(P, [1, 1, 1, 0, 0]);
  assert.ok(Math.abs(N[0] - 1 / 3) < 1e-9);
  assert.ok(Math.abs(N[3] - 2 / 3) < 1e-9);
  assert.equal(C.occupation([1, 2, 3, 0], [1]), null);
  assert.equal(C.familleSol(230, 128, 0), 2);
  assert.equal(C.familleSol(120, 30, 200), -1);
});
test('nuit : plus sombre loin des villes, un seul endroit par distance', () => {
  const V = [[47.5, 5.5, 100000]],
    p = (lo, d) => ({ sorte: 'vue', la: 47.5, lo, distance: d });
  assert.ok(C.lueur(V, 47.5, 5.5) > C.lueur(V, 47.5, 5.9));
  const R = C.endroitsSombres(V, [p(5.55, 3800), p(5.6, 7500), p(5.8, 22000), p(6.05, 41000)], 47.5, 5.5);
  assert.deepEqual(
    R.endroits.map(x => x.lo),
    [5.6, 5.8, 6.05],
  );
  assert.equal(C.motLueur(R.ici), 'ciel de ville');
  assert.deepEqual(C.endroitsSombres([], [], 47, 5).endroits, []);
});

test('lieu partagé : Google Maps, OpenStreetMap, coordonnées, simple nom', () => {
  const p = C.lirePartage;
  assert.deepEqual(p('geo:0,0?q=47.5,5.5(Tour+du+Test)'), { la: 47.5, lo: 5.5, nom: 'Tour du Test' });
  assert.deepEqual(p('Tour\nhttps://maps.app.goo.gl/x\nhttps://www.google.com/maps/place/Tour/@47.1,5.1,15z/data=!3d47.52!4d5.53'), {
    la: 47.52,
    lo: 5.53,
    nom: 'Tour',
  });
  assert.deepEqual(p('https://www.openstreetmap.org/#map=15/47.5/5.5'), { la: 47.5, lo: 5.5, nom: '' });
  assert.deepEqual(p('47.5, 5.5'), { la: 47.5, lo: 5.5, nom: '' });
  assert.deepEqual(p('geo:47.5,5.5'), { la: 47.5, lo: 5.5, nom: '' });
  assert.deepEqual(p('Château de Test\nhttps://maps.app.goo.gl/x'), { recherche: 'Château de Test' });
  assert.deepEqual(p('geo:0,0?q=Alpha'), { recherche: 'Alpha' });
  assert.equal(p('https://exemple.fr/'), null);
  assert.equal(p(''), null);
  assert.ok(p('100 % sûr'));
});
test('alertes de balade : ni les lieux visités, ni les lointains', () => {
  const x = (id, la, plus) => ({ id, nom: id, la, lo: 5.5, famille: 'chateau', article: 'A', ...plus }),
    L = C.aSignaler(
      [x('a', 47.52), x('vu', 47.51), x('loin', 48.5), x('fade', 47.5, { famille: 'monument', article: '' })],
      { vu: x('vu', 47.51, { statut: 'visite' }), b: x('b', 47.505, { statut: 'avoir' }) },
      47.5,
      5.5,
    );
  assert.deepEqual(
    L.map(y => y.id),
    ['b', 'a'],
  );
  assert.equal(L[0].d, undefined);
  assert.ok(C.enFrance(47, 5) && C.enFrance(-21.1, 55.5) && !C.enFrance(40, -74));
});
